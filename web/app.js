/* Movio Web Application Engine
 * Features: Apple TV-inspired hero & shelves, multi-profile localStorage state,
 * live Continue Watching & Watchlist, Details modal, Stremio-compatible HTTP addons,
 * instant search, keyboard/TV-remote shortcuts, and HTML5/HLS cinema video player.
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'movio_web_state_v1';
  const PROFILE_COLORS = ['#3b5f8a', '#7c5c43', '#496e5c', '#5b5b6b', '#8a5248', '#426b7a'];

  const DEFAULT_STATE = {
    activeProfileId: 'profile-1',
    profiles: [
      { id: 'profile-1', name: 'Alex', color: '#3b5f8a', watchlist: ['horizon-protocol', 'deep-trench', 'midnight-symphony'], progress: { ...DEFAULT_SEED_PROGRESS }, watched: [] },
      { id: 'profile-2', name: 'Maya', color: '#7c5c43', watchlist: ['glass-harbor', 'amber-drift'], progress: {}, watched: [] },
    ],
    addons: [],
  };

  let state = loadState();
  let addonItems = [];
  let addonShelves = [];
  let currentView = 'home';
  let activeFilter = 'All';
  let heroIndex = 0;
  let heroTimer = null;
  let heroPaused = false;
  let searchTypeFilter = 'all';
  let activeDetailsItem = null;
  let activeSeason = 1;
  let hlsInstance = null;
  let playerState = {
    item: null,
    season: null,
    episode: null,
    streams: [],
    streamIndex: 0,
    ccEnabled: false,
    speedIndex: 0,
    idleTimer: null,
    saveTick: 0,
  };

  const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
  const heroItems = MOVIO_CATALOG.filter((m) => m.hero);

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const el = {
    ambient: $('ambient-backdrop'),
    topNav: $('top-nav'),
    heroSection: $('hero-section'),
    heroSlides: $('hero-slides'),
    heroEyebrow: $('hero-eyebrow'),
    heroTitle: $('hero-title'),
    heroMeta: $('hero-meta'),
    heroSynopsis: $('hero-synopsis'),
    heroContent: document.querySelector('.hero-content'),
    heroPlayBtn: $('hero-play-btn'),
    heroPlayLabel: $('hero-play-label'),
    heroWatchlistBtn: $('hero-watchlist-btn'),
    heroWatchlistLabel: $('hero-watchlist-label'),
    heroWatchlistIcon: $('hero-watchlist-icon'),
    heroInfoBtn: $('hero-info-btn'),
    heroIndicators: $('hero-indicators'),
    viewHeader: $('view-header'),
    viewTitle: $('view-title'),
    viewSubtitle: $('view-subtitle'),
    viewFilterChips: $('view-filter-chips'),
    catalogRoot: $('catalog-root'),
    activeProfileInitial: $('active-profile-initial'),
    detailsModal: $('details-modal'),
    detailsBody: $('details-body'),
    searchModal: $('search-modal'),
    searchInput: $('search-input'),
    searchClearBtn: $('search-clear-btn'),
    searchResults: $('search-results'),
    addonsModal: $('addons-modal'),
    addonForm: $('addon-form'),
    addonUrlInput: $('addon-url-input'),
    addonStatus: $('addon-status'),
    addonsList: $('addons-list'),
    profileModal: $('profile-modal'),
    profilesGrid: $('profiles-grid'),
    profileCreateForm: $('profile-create-form'),
    profileNameInput: $('profile-name-input'),
    shortcutsModal: $('shortcuts-modal'),
    playerOverlay: $('player-overlay'),
    videoEl: $('video-el'),
    subtitleOverlay: $('subtitle-overlay'),
    playerSpinner: $('player-spinner'),
    playerTitle: $('player-title'),
    playerSubtitle: $('player-subtitle'),
    playerPlayBtn: $('player-play-btn'),
    playerPlayIcon: $('player-play-icon'),
    playerScrub: $('player-scrub'),
    playerScrubBuffer: $('player-scrub-buffer'),
    playerScrubFill: $('player-scrub-fill'),
    playerScrubThumb: $('player-scrub-thumb'),
    playerTimeCurrent: $('player-time-current'),
    playerTimeTotal: $('player-time-total'),
    playerVolume: $('player-volume'),
    playerSpeedBtn: $('player-speed-btn'),
    playerCcBtn: $('player-cc-btn'),
    playerSourceBtn: $('player-source-btn'),
    playerFeedback: $('player-center-feedback'),
    nextEpCard: $('next-episode-card'),
    nextEpTitle: $('next-ep-title'),
    nextEpPlayBtn: $('next-ep-play-btn'),
    toast: $('toast'),
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.profiles) || !parsed.profiles.length) return structuredClone(DEFAULT_STATE);
      return {
        activeProfileId: parsed.activeProfileId || parsed.profiles[0].id,
        profiles: parsed.profiles,
        addons: Array.isArray(parsed.addons) ? parsed.addons : [],
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }

  function getActiveProfile() {
    return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
  }

  function getAllItems() {
    return [...MOVIO_CATALOG, ...addonItems];
  }

  function findItemById(id) {
    return getAllItems().find((item) => item.id === id) || null;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatRemaining(progress) {
    const rem = Math.max(0, (progress.durationSec || 0) - (progress.positionSec || 0));
    const mins = Math.max(1, Math.round(rem / 60));
    return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2800);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── Profile Badge ── */
  function updateProfileBadge() {
    const profile = getActiveProfile();
    el.activeProfileInitial.textContent = (profile.name || 'M').slice(0, 1).toUpperCase();
    const btn = $('open-profile-btn');
    btn.style.background = `linear-gradient(145deg, ${profile.color}, #16161a)`;
    btn.title = `Profile: ${profile.name}`;
  }

  /* ── Hero Spotlight ── */
  function initHero() {
    el.heroSlides.innerHTML = heroItems
      .map(
        (item, idx) =>
          `<div class="hero-slide ${idx === 0 ? 'active' : ''}" data-index="${idx}">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" />
          </div>`
      )
      .join('');

    el.heroIndicators.innerHTML = heroItems
      .map(
        (item, idx) =>
          `<button class="hero-dot ${idx === 0 ? 'active' : ''}" role="tab" aria-label="Show ${escapeHtml(item.title)}" data-hero-index="${idx}"></button>`
      )
      .join('');

    el.heroIndicators.querySelectorAll('.hero-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        setHeroSlide(Number(dot.dataset.heroIndex));
        restartHeroAuto();
      });
    });

    $('hero-prev-btn').addEventListener('click', () => {
      setHeroSlide((heroIndex - 1 + heroItems.length) % heroItems.length);
      restartHeroAuto();
    });
    $('hero-next-btn').addEventListener('click', () => {
      setHeroSlide((heroIndex + 1) % heroItems.length);
      restartHeroAuto();
    });

    el.heroSection.addEventListener('mouseenter', () => { heroPaused = true; });
    el.heroSection.addEventListener('mouseleave', () => { heroPaused = false; });

    el.heroPlayBtn.addEventListener('click', () => {
      const item = heroItems[heroIndex];
      const prog = getActiveProfile().progress[item.id];
      if (prog && item.type === 'series' && item.seasons) {
        const ep = findEpisode(item, prog.season, prog.episode);
        openPlayer(item, prog.season, ep || item.seasons[0].episodes[0], prog.positionSec);
      } else if (item.type === 'series' && item.seasons?.length) {
        openPlayer(item, item.seasons[0].number, item.seasons[0].episodes[0], 0);
      } else {
        openPlayer(item, null, null, prog?.positionSec || 0);
      }
    });

    el.heroWatchlistBtn.addEventListener('click', () => {
      toggleWatchlist(heroItems[heroIndex].id);
      renderHeroMetaContent(heroItems[heroIndex]);
    });

    el.heroInfoBtn.addEventListener('click', () => {
      openDetails(heroItems[heroIndex]);
    });

    setHeroSlide(0, true);
    restartHeroAuto();
  }

  function setHeroSlide(index, immediate = false) {
    heroIndex = index;
    const item = heroItems[heroIndex];
    el.heroSlides.querySelectorAll('.hero-slide').forEach((slide, i) => {
      slide.classList.toggle('active', i === heroIndex);
    });
    el.heroIndicators.querySelectorAll('.hero-dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === heroIndex);
    });
    document.documentElement.style.setProperty('--accent-color', item.accent || '#7ea8d6');

    if (immediate) {
      renderHeroMetaContent(item);
      return;
    }
    el.heroContent.classList.add('transitioning');
    setTimeout(() => {
      renderHeroMetaContent(item);
      el.heroContent.classList.remove('transitioning');
    }, 180);
  }

  function renderHeroMetaContent(item) {
    const profile = getActiveProfile();
    const saved = profile.watchlist.includes(item.id);
    const prog = profile.progress[item.id];

    el.heroEyebrow.textContent = item.eyebrow || 'Movio Spotlight';
    el.heroTitle.textContent = item.title;
    el.heroSynopsis.textContent = item.synopsis;
    el.heroMeta.innerHTML = buildMetaRowHtml(item);

    if (prog && prog.positionSec > 30) {
      el.heroPlayLabel.textContent = item.type === 'series' && prog.episode
        ? `Resume S${prog.season} E${prog.episode}`
        : 'Resume';
    } else {
      el.heroPlayLabel.textContent = item.type === 'series' ? 'Play S1 E1' : 'Play';
    }

    el.heroWatchlistBtn.classList.toggle('active-saved', saved);
    el.heroWatchlistLabel.textContent = saved ? 'In Up Next' : 'Up Next';
    el.heroWatchlistIcon.innerHTML = saved
      ? '<path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
      : '<path d="M12 5v14M5 12h14"/>';
  }

  function buildMetaRowHtml(item) {
    const parts = [];
    if (item.genres?.[0]) parts.push(`<span>${escapeHtml(item.genres[0])}</span>`);
    if (item.year) parts.push(`<span>${escapeHtml(item.year)}</span>`);
    if (item.runtime) parts.push(`<span>${escapeHtml(item.runtime)}</span>`);
    let html = parts.join('<span class="meta-dot"></span>');
    if (item.rating) {
      html += `<span class="meta-dot"></span><span class="meta-rating"><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z"/></svg>${escapeHtml(item.rating)}</span>`;
    }
    if (item.maturity) {
      html += `<span class="meta-badge">${escapeHtml(item.maturity)}</span>`;
    }
    (item.badges || []).slice(0, 3).forEach((b) => {
      html += `<span class="meta-badge">${escapeHtml(b)}</span>`;
    });
    return html;
  }

  function restartHeroAuto() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => {
      if (!heroPaused && currentView === 'home' && document.querySelectorAll('.modal-overlay:not(.hidden), .player-overlay:not(.hidden)').length === 0) {
        setHeroSlide((heroIndex + 1) % heroItems.length);
      }
    }, 7500);
  }

  /* ── Cards & Shelves ── */
  function createMediaCardHtml(item, opts = {}) {
    const progress = opts.progress || null;
    const pct = progress && progress.durationSec > 0
      ? Math.min(100, Math.max(4, Math.round((progress.positionSec / progress.durationSec) * 100)))
      : 0;

    const subtitleText = progress
      ? `${item.type === 'series' && progress.episode ? `S${progress.season} · E${progress.episode} · ` : ''}${formatRemaining(progress)}`
      : `${item.year || ''} ${item.genres?.[0] ? '· ' + item.genres[0] : ''}`.trim();

    return `
      <div class="media-card" tabindex="0" role="button" data-item-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.title)}">
        <div class="media-card-thumb">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" />
          <div class="card-play-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 001.52.85l10.6-6.86a1 1 0 000-1.7L9.52 4.29A1 1 0 008 5.14z"/></svg>
          </div>
          <div class="card-overlay-bottom">
            ${item.eyebrow ? `<div class="card-eyebrow">${escapeHtml(item.eyebrow)}</div>` : ''}
            <div class="card-title-overlay">${escapeHtml(item.title)}</div>
          </div>
          ${progress ? `<div class="card-progress-bar"><div class="card-progress-fill" style="width:${pct}%"></div></div>` : ''}
        </div>
        ${opts.showMetaBelow !== false ? `
          <div class="card-meta-below">
            <div class="card-meta-left">
              <div class="card-label-title">${escapeHtml(item.title)}</div>
              <div class="card-label-sub">${escapeHtml(subtitleText)}</div>
            </div>
            ${opts.removableProgress ? `
              <button class="card-remove-btn" data-remove-progress="${escapeHtml(item.id)}" title="Remove from Continue Watching" aria-label="Remove ${escapeHtml(item.title)}">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
              </button>
            ` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  function createShelfHtml(title, subtitle, items, opts = {}) {
    if (!items.length) return '';
    const isRanked = opts.style === 'ranked';
    const cardsHtml = items
      .map((item, i) => {
        if (isRanked) {
          const subtitleText = `${item.year || ''} ${item.genres?.[0] ? '· ' + item.genres[0] : ''}`.trim();
          return `
            <div class="ranked-card" tabindex="0" role="button" data-item-id="${escapeHtml(item.id)}" aria-label="#${i + 1} ${escapeHtml(item.title)}">
              <div class="ranked-thumb-row">
                <div class="rank-num" aria-hidden="true">${i + 1}</div>
                <div class="media-card-thumb">
                  <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" />
                  <div class="card-play-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 001.52.85l10.6-6.86a1 1 0 000-1.7L9.52 4.29A1 1 0 008 5.14z"/></svg>
                  </div>
                  <div class="card-overlay-bottom">
                    ${item.eyebrow ? `<div class="card-eyebrow">${escapeHtml(item.eyebrow)}</div>` : ''}
                    <div class="card-title-overlay">${escapeHtml(item.title)}</div>
                  </div>
                </div>
              </div>
              <div class="card-meta-below">
                <div class="card-meta-left">
                  <div class="card-label-title">${escapeHtml(item.title)}</div>
                  <div class="card-label-sub">${escapeHtml(subtitleText)}</div>
                </div>
              </div>
            </div>
          `;
        }
        return createMediaCardHtml(item, {
          progress: opts.progressMap ? opts.progressMap[item.id] : null,
          removableProgress: opts.removableProgress,
        });
      })
      .join('');

    return `
      <section class="shelf" data-shelf="${escapeHtml(opts.id || title)}">
        <div class="shelf-header">
          <div class="shelf-title-group">
            <h2 class="shelf-title">${escapeHtml(title)}</h2>
            ${subtitle ? `<span class="shelf-subtitle">${escapeHtml(subtitle)}</span>` : ''}
          </div>
        </div>
        <div class="shelf-carousel-wrap">
          <button class="shelf-chevron prev" aria-label="Scroll left">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <div class="shelf-track">${cardsHtml}</div>
          <button class="shelf-chevron next" aria-label="Scroll right">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        </div>
      </section>
    `;
  }

  function bindCardAndShelfEvents(container) {
    container.querySelectorAll('.shelf-carousel-wrap').forEach((wrap) => {
      const track = wrap.querySelector('.shelf-track');
      const prev = wrap.querySelector('.shelf-chevron.prev');
      const next = wrap.querySelector('.shelf-chevron.next');
      if (prev) prev.addEventListener('click', () => track.scrollBy({ left: -Math.round(track.clientWidth * 0.78), behavior: 'smooth' }));
      if (next) next.addEventListener('click', () => track.scrollBy({ left: Math.round(track.clientWidth * 0.78), behavior: 'smooth' }));
    });

    container.querySelectorAll('[data-remove-progress]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.removeProgress;
        const profile = getActiveProfile();
        delete profile.progress[id];
        saveState();
        renderCurrentView();
        showToast('Removed from Continue Watching');
      });
    });

    container.querySelectorAll('[data-item-id]').forEach((card) => {
      // Avoid double binding nested media-card inside ranked-card
      if (card.parentElement?.classList.contains('ranked-card')) return;
      const open = () => {
        const item = findItemById(card.dataset.itemId);
        if (item) openDetails(item);
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });
  }

  /* ── View Router ── */
  function setView(view) {
    currentView = view;
    activeFilter = 'All';
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderCurrentView();
  }

  function renderCurrentView() {
    const profile = getActiveProfile();
    const isHome = currentView === 'home';

    el.heroSection.classList.toggle('hidden', !isHome);
    el.viewHeader.classList.toggle('hidden', isHome);
    el.catalogRoot.classList.toggle('overlap-hero', isHome);

    if (isHome) {
      renderHeroMetaContent(heroItems[heroIndex]);
      let html = '';

      // Continue Watching shelf
      const cwEntries = Object.entries(profile.progress || {})
        .filter(([id, p]) => p && p.positionSec > 10 && findItemById(id))
        .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      if (cwEntries.length) {
        const cwItems = cwEntries.map(([id]) => findItemById(id));
        html += createShelfHtml('Continue Watching', 'Pick up right where you left off', cwItems, {
          id: 'continue-watching',
          progressMap: profile.progress,
          removableProgress: true,
        });
      }

      // Watchlist / Up Next
      const wlItems = (profile.watchlist || []).map(findItemById).filter(Boolean);
      if (wlItems.length) {
        html += createShelfHtml('Up Next', `${profile.name}'s saved queue`, wlItems, { id: 'up-next' });
      }

      // Curated shelves
      CURATED_SHELVES.forEach((shelf) => {
        const items = shelf.ids.map(findItemById).filter(Boolean);
        html += createShelfHtml(shelf.title, shelf.subtitle, items, { id: shelf.id, style: shelf.style });
      });

      // Live addon shelves
      addonShelves.forEach((shelf) => {
        html += createShelfHtml(shelf.title, shelf.subtitle, shelf.items, { id: shelf.id });
      });

      el.catalogRoot.innerHTML = html;
      bindCardAndShelfEvents(el.catalogRoot);
      return;
    }

    if (currentView === 'movies' || currentView === 'shows') {
      const targetType = currentView === 'movies' ? 'movie' : 'series';
      const all = getAllItems().filter((i) => i.type === targetType);
      const genres = ['All', ...new Set(all.flatMap((i) => i.genres || []))];
      el.viewTitle.textContent = currentView === 'movies' ? 'Movies' : 'Shows';
      el.viewSubtitle.textContent = currentView === 'movies'
        ? 'Feature films curated in 4K Dolby Vision'
        : 'Original series and prestige dramas';
      renderFilterChips(genres);
      const filtered = activeFilter === 'All' ? all : all.filter((i) => (i.genres || []).includes(activeFilter));
      el.catalogRoot.innerHTML = `<div class="catalog-grid">${filtered.map((i) => createMediaCardHtml(i)).join('')}</div>`;
      bindCardAndShelfEvents(el.catalogRoot);
      return;
    }

    if (currentView === 'discover') {
      const all = getAllItems();
      const genres = ['All', 'Sci-Fi', 'Thriller', 'Mystery', 'Drama', 'Documentary', 'Adventure'];
      el.viewTitle.textContent = 'Discover';
      el.viewSubtitle.textContent = state.addons.length
        ? `Curated showcase + ${state.addons.length} connected addon${state.addons.length > 1 ? 's' : ''}`
        : 'Explore by genre or connect Stremio addons for live catalogs';
      renderFilterChips(genres);
      const filtered = activeFilter === 'All' ? all : all.filter((i) => (i.genres || []).includes(activeFilter));
      el.catalogRoot.innerHTML = `<div class="catalog-grid">${filtered.map((i) => createMediaCardHtml(i)).join('')}</div>`;
      bindCardAndShelfEvents(el.catalogRoot);
      return;
    }

    if (currentView === 'library') {
      el.viewTitle.textContent = 'Library';
      el.viewSubtitle.textContent = `${profile.name}'s saved titles and watch history`;
      renderFilterChips(['All', 'Up Next', 'Watched']);
      let items = [];
      if (activeFilter === 'Up Next') {
        items = profile.watchlist.map(findItemById).filter(Boolean);
      } else if (activeFilter === 'Watched') {
        items = profile.watched.map(findItemById).filter(Boolean);
      } else {
        const ids = [...new Set([...profile.watchlist, ...profile.watched, ...Object.keys(profile.progress || {})])];
        items = ids.map(findItemById).filter(Boolean);
      }
      if (!items.length) {
        el.catalogRoot.innerHTML = `
          <div class="empty-state">
            <h3>Your Library is Empty</h3>
            <p>Add movies and series to Up Next or start watching to track your progress here.</p>
            <button class="btn-primary" id="empty-browse-btn">Browse Home</button>
          </div>
        `;
        $('empty-browse-btn')?.addEventListener('click', () => setView('home'));
      } else {
        el.catalogRoot.innerHTML = `<div class="catalog-grid">${items.map((i) => createMediaCardHtml(i, { progress: profile.progress[i.id] })).join('')}</div>`;
        bindCardAndShelfEvents(el.catalogRoot);
      }
    }
  }

  function renderFilterChips(options) {
    el.viewFilterChips.innerHTML = options
      .map((opt) => `<button class="chip ${opt === activeFilter ? 'active' : ''}" data-filter="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`)
      .join('');
    el.viewFilterChips.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeFilter = chip.dataset.filter;
        renderCurrentView();
      });
    });
  }

  /* ── Watchlist & Watched ── */
  function toggleWatchlist(id) {
    const profile = getActiveProfile();
    const idx = profile.watchlist.indexOf(id);
    if (idx >= 0) {
      profile.watchlist.splice(idx, 1);
      showToast('Removed from Up Next');
    } else {
      profile.watchlist.unshift(id);
      showToast('Added to Up Next');
    }
    saveState();
    if (currentView === 'home' || currentView === 'library') renderCurrentView();
  }

  function toggleWatched(id) {
    const profile = getActiveProfile();
    const idx = profile.watched.indexOf(id);
    if (idx >= 0) {
      profile.watched.splice(idx, 1);
      showToast('Marked as unwatched');
    } else {
      profile.watched.push(id);
      showToast('Marked as watched');
    }
    saveState();
  }

  /* ── Details Modal ── */
  function findEpisode(item, seasonNum, epNum) {
    const season = item.seasons?.find((s) => s.number === seasonNum);
    return season?.episodes?.find((e) => e.number === epNum) || null;
  }

  async function openDetails(item) {
    activeDetailsItem = item;
    activeSeason = item.seasons?.[0]?.number || 1;
    renderDetailsModal(item);
    openModal('details-modal');

    // If this title came from a Stremio addon, try fetching real streams live
    if (item.addonUrl && item.imdbId) {
      try {
        const res = await fetch(`${item.addonUrl}/stream/${item.type}/${encodeURIComponent(item.imdbId)}.json`);
        if (res.ok) {
          const data = await res.json();
          const liveStreams = (data.streams || [])
            .filter((s) => s.url)
            .slice(0, 6)
            .map((s) => ({
              url: s.url,
              label: [s.name, s.title].filter(Boolean).join(' · ').replace(/\n/g, ' '),
              kind: s.url.includes('.m3u8') ? 'hls' : 'mp4',
            }));
          if (liveStreams.length && activeDetailsItem?.id === item.id) {
            item.streams = [...liveStreams, ...(item.streams || [])];
            renderDetailsModal(item);
          }
        }
      } catch {
        // Ignore CORS or network failures gracefully
      }
    }
  }

  function renderDetailsModal(item) {
    const profile = getActiveProfile();
    const saved = profile.watchlist.includes(item.id);
    const watched = profile.watched.includes(item.id);
    const prog = profile.progress[item.id];
    const similar = MOVIO_CATALOG.filter((m) => m.id !== item.id && m.genres?.some((g) => item.genres?.includes(g))).slice(0, 4);
    const streams = item.streams?.length ? item.streams : [SAMPLE_STREAMS.tearsOfSteel];

    const seasonsHtml = item.seasons?.length
      ? `
        <div class="details-section">
          <div class="details-section-head">
            <h3 class="details-section-title">Episodes</h3>
            <div class="filter-chips">
              ${item.seasons
                .map((s) => `<button class="chip ${s.number === activeSeason ? 'active' : ''}" data-season="${s.number}">Season ${s.number}</button>`)
                .join('')}
            </div>
          </div>
          <div class="episodes-list">
            ${(item.seasons.find((s) => s.number === activeSeason)?.episodes || [])
              .map(
                (ep) => `
                  <button class="episode-row" data-play-ep="${ep.number}">
                    <div class="ep-thumb"><img src="${escapeHtml(ep.image || item.image)}" alt="${escapeHtml(ep.title)}" /></div>
                    <div class="ep-info">
                      <h4>${ep.number}. ${escapeHtml(ep.title)}</h4>
                      <p>${escapeHtml(ep.synopsis || '')}</p>
                    </div>
                    <div class="ep-meta">${escapeHtml(ep.duration || '')}</div>
                  </button>
                `
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    el.detailsBody.innerHTML = `
      <div class="details-hero">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" />
        <div class="details-hero-scrim"></div>
        <div class="details-hero-content">
          ${item.eyebrow ? `<div class="hero-eyebrow">${escapeHtml(item.eyebrow)}</div>` : ''}
          <h2 id="details-title" class="details-title">${escapeHtml(item.title)}</h2>
          <div class="hero-meta">${buildMetaRowHtml(item)}</div>
        </div>
      </div>

      <div class="details-body-pad">
        <div class="hero-actions">
          <button id="details-play-btn" class="btn-primary">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 001.52.85l10.6-6.86a1 1 0 000-1.7L9.52 4.29A1 1 0 008 5.14z"/></svg>
            <span>${prog && prog.positionSec > 30 ? 'Resume' : 'Play'}</span>
          </button>
          <button id="details-watchlist-btn" class="btn-glass ${saved ? 'active-saved' : ''}">
            ${saved ? '✓ In Up Next' : '+ Up Next'}
          </button>
          <button id="details-watched-btn" class="btn-glass btn-glass-subtle">
            ${watched ? '✓ Watched' : 'Mark Watched'}
          </button>
        </div>

        <div class="details-grid">
          <div>
            <p class="details-synopsis">${escapeHtml(item.synopsis || item.tagline || 'Stream in crisp HD/4K through your connected sources.')}</p>
          </div>
          <div class="details-meta-list">
            ${item.director ? `<div class="details-meta-row"><span>Director</span><strong>${escapeHtml(item.director)}</strong></div>` : ''}
            ${item.cast?.length ? `<div class="details-meta-row"><span>Cast</span>${escapeHtml(item.cast.join(', '))}</div>` : ''}
            ${item.genres?.length ? `<div class="details-meta-row"><span>Genres</span>${escapeHtml(item.genres.join(' · '))}</div>` : ''}
          </div>
        </div>

        ${seasonsHtml}

        <div class="details-section">
          <div class="details-section-head">
            <h3 class="details-section-title">Available Streams</h3>
            <span class="shelf-subtitle">${streams.length} playable source${streams.length > 1 ? 's' : ''}</span>
          </div>
          <div class="streams-list">
            ${streams
              .map(
                (s, idx) => `
                  <button class="stream-row" data-stream-idx="${idx}">
                    <div>
                      <div class="stream-row-title">${escapeHtml(s.label || `Stream ${idx + 1}`)}</div>
                      <div class="stream-row-sub">${escapeHtml(s.kind === 'hls' ? 'HLS Adaptive Stream' : 'Direct HTTP Video')}</div>
                    </div>
                    <span class="meta-badge">Play</span>
                  </button>
                `
              )
              .join('')}
          </div>
        </div>

        ${similar.length ? `
          <div class="details-section">
            <div class="details-section-head">
              <h3 class="details-section-title">More Like This</h3>
            </div>
            <div class="similar-row">
              ${similar.map((s) => createMediaCardHtml(s, { showMetaBelow: false })).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    $('details-play-btn').addEventListener('click', () => {
      closeModal('details-modal');
      if (item.type === 'series' && item.seasons?.length) {
        const ep = prog?.season ? findEpisode(item, prog.season, prog.episode) : null;
        openPlayer(item, prog?.season || item.seasons[0].number, ep || item.seasons[0].episodes[0], prog?.positionSec || 0, 0);
      } else {
        openPlayer(item, null, null, prog?.positionSec || 0, 0);
      }
    });

    $('details-watchlist-btn').addEventListener('click', () => {
      toggleWatchlist(item.id);
      renderDetailsModal(item);
    });

    $('details-watched-btn').addEventListener('click', () => {
      toggleWatched(item.id);
      renderDetailsModal(item);
    });

    el.detailsBody.querySelectorAll('[data-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSeason = Number(btn.dataset.season);
        renderDetailsModal(item);
      });
    });

    el.detailsBody.querySelectorAll('[data-play-ep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ep = findEpisode(item, activeSeason, Number(btn.dataset.playEp));
        closeModal('details-modal');
        openPlayer(item, activeSeason, ep, 0, 0);
      });
    });

    el.detailsBody.querySelectorAll('[data-stream-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.streamIdx);
        closeModal('details-modal');
        const ep = item.seasons?.[0]?.episodes?.[0] || null;
        openPlayer(item, item.seasons?.[0]?.number || null, ep, 0, idx);
      });
    });

    bindCardAndShelfEvents(el.detailsBody);
  }

  /* ── Cinema Video Player ── */
  function openPlayer(item, seasonNum, episodeObj, startSec = 0, streamIdx = 0) {
    const streams = item.streams?.length ? item.streams : [SAMPLE_STREAMS.tearsOfSteel];
    playerState = {
      item,
      season: seasonNum,
      episode: episodeObj,
      streams,
      streamIndex: Math.min(streamIdx, streams.length - 1),
      ccEnabled: false,
      speedIndex: 0,
      idleTimer: null,
      saveTick: 0,
    };

    el.playerTitle.textContent = item.title;
    el.playerSubtitle.textContent = episodeObj
      ? `S${seasonNum} · E${episodeObj.number} — ${episodeObj.title}`
      : `${item.year || ''} · ${streams[playerState.streamIndex].label}`;
    el.playerCcBtn.classList.remove('active');
    el.subtitleOverlay.classList.add('hidden');
    el.playerSpeedBtn.textContent = '1×';
    el.nextEpCard.classList.add('hidden');

    el.playerOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    loadStreamSource(streams[playerState.streamIndex], startSec);
    resetPlayerIdle();
  }

  function loadStreamSource(stream, startSec = 0) {
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    el.playerSpinner.classList.remove('hidden');

    const video = el.videoEl;
    const isHls = stream.kind === 'hls' || stream.url.includes('.m3u8');

    const onReady = () => {
      el.playerSpinner.classList.add('hidden');
      if (startSec > 2 && video.duration && startSec < video.duration - 15) {
        video.currentTime = startSec;
      }
      video.play().catch(() => {});
      updatePlayIcon();
    };

    if (isHls && window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls();
      hlsInstance.loadSource(stream.url);
      hlsInstance.attachMedia(video);
      hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, onReady);
      hlsInstance.on(window.Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          el.playerSpinner.classList.add('hidden');
          showToast('Stream error — try switching Source');
        }
      });
    } else {
      video.src = stream.url;
      video.addEventListener('loadedmetadata', onReady, { once: true });
    }
  }

  function closePlayer() {
    persistPlayerProgress();
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    el.videoEl.pause();
    el.videoEl.removeAttribute('src');
    el.videoEl.load();
    el.playerOverlay.classList.add('hidden');
    el.playerOverlay.classList.remove('idle');
    document.body.style.overflow = '';
    clearTimeout(playerState.idleTimer);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    renderCurrentView();
  }

  function persistPlayerProgress() {
    if (!playerState.item) return;
    const v = el.videoEl;
    if (!v.duration || !Number.isFinite(v.duration) || v.currentTime < 5) return;
    const profile = getActiveProfile();
    profile.progress[playerState.item.id] = {
      episodeKey: playerState.episode ? `s${playerState.season}e${playerState.episode.number}` : 'movie',
      season: playerState.season,
      episode: playerState.episode?.number,
      episodeTitle: playerState.episode?.title,
      positionSec: Math.floor(v.currentTime),
      durationSec: Math.floor(v.duration),
      updatedAt: Date.now(),
    };
    saveState();
  }

  function updatePlayIcon() {
    const paused = el.videoEl.paused;
    el.playerPlayIcon.innerHTML = paused
      ? '<path d="M8 5.14v13.72a1 1 0 001.52.85l10.6-6.86a1 1 0 000-1.7L9.52 4.29A1 1 0 008 5.14z"/>'
      : '<rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/>';
  }

  function flashFeedback(text) {
    el.playerFeedback.textContent = text;
    el.playerFeedback.classList.remove('hidden');
    clearTimeout(el.playerFeedback._t);
    el.playerFeedback._t = setTimeout(() => el.playerFeedback.classList.add('hidden'), 650);
  }

  function resetPlayerIdle() {
    el.playerOverlay.classList.remove('idle');
    clearTimeout(playerState.idleTimer);
    playerState.idleTimer = setTimeout(() => {
      if (!el.videoEl.paused && !el.playerOverlay.classList.contains('hidden')) {
        el.playerOverlay.classList.add('idle');
      }
    }, 3000);
  }

  function initPlayerEvents() {
    const v = el.videoEl;
    $('player-close-btn').addEventListener('click', closePlayer);
    el.playerPlayBtn.addEventListener('click', () => {
      if (v.paused) v.play().catch(() => {}); else v.pause();
    });
    $('player-back10-btn').addEventListener('click', () => {
      v.currentTime = Math.max(0, v.currentTime - 10);
      flashFeedback('−10s');
    });
    $('player-fwd10-btn').addEventListener('click', () => {
      v.currentTime = Math.min(v.duration || Infinity, v.currentTime + 10);
      flashFeedback('+10s');
    });
    $('player-mute-btn').addEventListener('click', () => {
      v.muted = !v.muted;
      el.playerVolume.value = v.muted ? 0 : v.volume;
      flashFeedback(v.muted ? 'Muted' : 'Unmuted');
    });
    el.playerVolume.addEventListener('input', () => {
      v.volume = Number(el.playerVolume.value);
      v.muted = v.volume === 0;
    });
    el.playerSpeedBtn.addEventListener('click', () => {
      playerState.speedIndex = (playerState.speedIndex + 1) % SPEEDS.length;
      const spd = SPEEDS[playerState.speedIndex];
      v.playbackRate = spd;
      el.playerSpeedBtn.textContent = `${spd}×`;
      flashFeedback(`Speed ${spd}×`);
    });
    el.playerCcBtn.addEventListener('click', () => {
      playerState.ccEnabled = !playerState.ccEnabled;
      el.playerCcBtn.classList.toggle('active', playerState.ccEnabled);
      el.subtitleOverlay.classList.toggle('hidden', !playerState.ccEnabled);
      flashFeedback(playerState.ccEnabled ? 'Captions On' : 'Captions Off');
    });
    el.playerSourceBtn.addEventListener('click', () => {
      if (!playerState.streams.length) return;
      playerState.streamIndex = (playerState.streamIndex + 1) % playerState.streams.length;
      const next = playerState.streams[playerState.streamIndex];
      const t = v.currentTime;
      loadStreamSource(next, t);
      showToast(`Source: ${next.label}`);
    });
    $('player-pip-btn').addEventListener('click', async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else if (document.pictureInPictureEnabled) await v.requestPictureInPicture();
      } catch {
        showToast('Picture-in-Picture unavailable');
      }
    });
    $('player-fullscreen-btn').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else el.playerOverlay.requestFullscreen?.().catch(() => {});
    });

    v.addEventListener('play', updatePlayIcon);
    v.addEventListener('pause', () => { updatePlayIcon(); resetPlayerIdle(); });
    v.addEventListener('waiting', () => el.playerSpinner.classList.remove('hidden'));
    v.addEventListener('playing', () => el.playerSpinner.classList.add('hidden'));
    v.addEventListener('click', () => { if (v.paused) v.play().catch(() => {}); else v.pause(); });
    el.playerOverlay.addEventListener('mousemove', resetPlayerIdle);
    el.playerOverlay.addEventListener('touchstart', resetPlayerIdle, { passive: true });

    v.addEventListener('timeupdate', () => {
      const dur = v.duration || 0;
      const cur = v.currentTime || 0;
      const pct = dur > 0 ? (cur / dur) * 100 : 0;
      el.playerTimeCurrent.textContent = formatTime(cur);
      el.playerTimeTotal.textContent = formatTime(dur);
      el.playerScrubFill.style.width = `${pct}%`;
      el.playerScrubThumb.style.left = `${pct}%`;

      if (v.buffered.length && dur > 0) {
        const end = v.buffered.end(v.buffered.length - 1);
        el.playerScrubBuffer.style.width = `${Math.min(100, (end / dur) * 100)}%`;
      }

      if (playerState.ccEnabled && playerState.item?.captions) {
        const cue = playerState.item.captions.find((c) => cur >= c.start && cur <= c.end);
        el.subtitleOverlay.textContent = cue ? cue.text : '';
        el.subtitleOverlay.classList.toggle('hidden', !cue);
      }

      // Show Next Episode prompt near end
      if (dur > 60 && dur - cur < 45 && playerState.episode && playerState.item?.seasons) {
        const nextEp = findEpisode(playerState.item, playerState.season, playerState.episode.number + 1);
        if (nextEp) {
          el.nextEpTitle.textContent = `E${nextEp.number} · ${nextEp.title}`;
          el.nextEpCard.classList.remove('hidden');
          el.nextEpPlayBtn.onclick = () => openPlayer(playerState.item, playerState.season, nextEp, 0, playerState.streamIndex);
        }
      } else {
        el.nextEpCard.classList.add('hidden');
      }

      playerState.saveTick += 1;
      if (playerState.saveTick % 12 === 0) persistPlayerProgress();
    });

    el.playerScrub.addEventListener('click', (e) => {
      const rect = el.playerScrub.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      if (v.duration) v.currentTime = ratio * v.duration;
    });
  }

  /* ── Search ── */
  function openSearch() {
    openModal('search-modal');
    el.searchInput.focus();
    renderSearchResults();
  }

  function renderSearchResults() {
    const q = el.searchInput.value.trim().toLowerCase();
    el.searchClearBtn.classList.toggle('hidden', !q);
    let pool = getAllItems();
    if (searchTypeFilter !== 'all') pool = pool.filter((i) => i.type === searchTypeFilter);
    const results = q
      ? pool.filter((i) =>
          [i.title, i.director, i.synopsis, ...(i.genres || []), ...(i.cast || [])]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : pool.slice(0, 8);

    if (!results.length) {
      el.searchResults.innerHTML = `<div class="empty-state" style="grid-column:1/-1;margin:32px auto"><p>No titles match "${escapeHtml(q)}".</p></div>`;
      return;
    }
    el.searchResults.innerHTML = results.map((i) => createMediaCardHtml(i)).join('');
    bindCardAndShelfEvents(el.searchResults);
    el.searchResults.querySelectorAll('.media-card').forEach((c) => {
      c.addEventListener('click', () => closeModal('search-modal'), { capture: true });
    });
  }

  /* ── Stremio-Compatible Addons ── */
  async function installAddon(manifestUrl) {
    const cleanUrl = manifestUrl.trim().replace(/\/+$/, '');
    const normalized = cleanUrl.endsWith('/manifest.json') ? cleanUrl : `${cleanUrl}/manifest.json`;
    const baseUrl = normalized.replace(/\/manifest\.json$/, '');

    setAddonStatus('Connecting to addon manifest...');
    try {
      const res = await fetch(normalized);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const manifest = await res.json();
      if (!manifest?.name || !manifest?.id) throw new Error('Invalid Stremio manifest');

      if (!state.addons.some((a) => a.baseUrl === baseUrl)) {
        state.addons.push({ id: manifest.id, name: manifest.name, description: manifest.description || '', baseUrl, catalogs: (manifest.catalogs || []).slice(0, 3) });
        saveState();
      }
      setAddonStatus(`Installed "${manifest.name}". Loading live catalogs...`);
      await hydrateAddonCatalogs();
      renderAddonsList();
      renderCurrentView();
      setAddonStatus(`Connected to "${manifest.name}" — live shelves added to Home & Discover.`);
      showToast(`Installed ${manifest.name}`);
    } catch (err) {
      setAddonStatus(`Could not load manifest: ${err.message}. Check URL or CORS settings.`);
    }
  }

  async function hydrateAddonCatalogs() {
    addonItems = [];
    addonShelves = [];
    for (const addon of state.addons) {
      for (const cat of (addon.catalogs || []).slice(0, 2)) {
        try {
          const res = await fetch(`${addon.baseUrl}/catalog/${encodeURIComponent(cat.type)}/${encodeURIComponent(cat.id)}.json`);
          if (!res.ok) continue;
          const data = await res.json();
          const metas = (data.metas || []).slice(0, 12).map((m) => ({
            id: `addon-${addon.id}-${m.id}`,
            imdbId: m.id,
            addonUrl: addon.baseUrl,
            title: m.name || 'Untitled',
            eyebrow: addon.name,
            type: m.type === 'series' ? 'series' : 'movie',
            year: (m.releaseInfo || '').slice(0, 4),
            rating: m.imdbRating || '',
            runtime: m.runtime || '',
            genres: m.genres || [],
            badges: ['Addon'],
            image: m.background || m.poster || './assets/horizon-protocol.jpg',
            synopsis: m.description || '',
            streams: [],
          }));
          if (metas.length) {
            addonItems.push(...metas);
            addonShelves.push({
              id: `addon-shelf-${addon.id}-${cat.id}`,
              title: `${cat.name || cat.id} (${addon.name})`,
              subtitle: `Live ${cat.type} catalog`,
              items: metas,
            });
          }
        } catch {
          // Skip unreachable catalog
        }
      }
    }
  }

  function setAddonStatus(msg) {
    el.addonStatus.textContent = msg;
    el.addonStatus.classList.remove('hidden');
  }

  function renderAddonsList() {
    if (!state.addons.length) {
      el.addonsList.innerHTML = `<p style="font-size:13px;color:var(--text-muted);padding-top:8px">No external addons installed yet. Try the Cinemeta preset above to pull live movies &amp; shows.</p>`;
      return;
    }
    el.addonsList.innerHTML = state.addons
      .map(
        (a) => `
          <div class="addon-item">
            <div>
              <h4>${escapeHtml(a.name)}</h4>
              <p>${escapeHtml(a.baseUrl)}</p>
            </div>
            <button class="chip" data-remove-addon="${escapeHtml(a.baseUrl)}">Remove</button>
          </div>
        `
      )
      .join('');
    el.addonsList.querySelectorAll('[data-remove-addon]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.addons = state.addons.filter((a) => a.baseUrl !== btn.dataset.removeAddon);
        saveState();
        await hydrateAddonCatalogs();
        renderAddonsList();
        renderCurrentView();
        showToast('Addon removed');
      });
    });
  }

  /* ── Profiles ── */
  function renderProfilesModal() {
    const active = getActiveProfile();
    el.profilesGrid.innerHTML = state.profiles
      .map(
        (p) => `
          <button class="profile-card ${p.id === active.id ? 'active' : ''}" data-profile-id="${escapeHtml(p.id)}">
            <span class="profile-circle" style="background:linear-gradient(145deg, ${p.color}, #18181b)">${escapeHtml(p.name.slice(0, 1).toUpperCase())}</span>
            <span class="profile-name">${escapeHtml(p.name)}</span>
          </button>
        `
      )
      .join('');
    el.profilesGrid.querySelectorAll('[data-profile-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeProfileId = btn.dataset.profileId;
        saveState();
        updateProfileBadge();
        closeModal('profile-modal');
        renderCurrentView();
        showToast(`Switched to ${getActiveProfile().name}`);
      });
    });
  }

  /* ── Modal Helpers ── */
  function openModal(id) {
    $(id).classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
    if (document.querySelectorAll('.modal-overlay:not(.hidden), .player-overlay:not(.hidden)').length === 0) {
      document.body.style.overflow = '';
    }
  }

  /* ── Event Wiring ── */
  function bindGlobalEvents() {
    window.addEventListener('scroll', () => {
      el.topNav.classList.toggle('scrolled', window.scrollY > 36);
    }, { passive: true });

    $('brand-btn').addEventListener('click', () => setView('home'));
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    $('open-search-btn').addEventListener('click', openSearch);
    el.searchInput.addEventListener('input', renderSearchResults);
    el.searchClearBtn.addEventListener('click', () => {
      el.searchInput.value = '';
      renderSearchResults();
      el.searchInput.focus();
    });
    document.querySelectorAll('[data-search-type]').forEach((chip) => {
      chip.addEventListener('click', () => {
        searchTypeFilter = chip.dataset.searchType;
        document.querySelectorAll('[data-search-type]').forEach((c) => c.classList.toggle('active', c === chip));
        renderSearchResults();
      });
    });

    const openAddons = () => { renderAddonsList(); openModal('addons-modal'); };
    $('open-addons-btn').addEventListener('click', openAddons);
    $('footer-addons-btn').addEventListener('click', openAddons);
    $('preset-cinemeta-btn').addEventListener('click', () => {
      el.addonUrlInput.value = 'https://v3-cinemeta.strem.io/manifest.json';
      installAddon('https://v3-cinemeta.strem.io/manifest.json');
    });
    el.addonForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (el.addonUrlInput.value.trim()) installAddon(el.addonUrlInput.value);
    });

    $('open-profile-btn').addEventListener('click', () => { renderProfilesModal(); openModal('profile-modal'); });
    el.profileCreateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = el.profileNameInput.value.trim();
      if (!name) return;
      const newProfile = {
        id: `profile-${Date.now()}`,
        name,
        color: PROFILE_COLORS[state.profiles.length % PROFILE_COLORS.length],
        watchlist: [],
        progress: {},
        watched: [],
      };
      state.profiles.push(newProfile);
      state.activeProfileId = newProfile.id;
      saveState();
      el.profileNameInput.value = '';
      updateProfileBadge();
      renderProfilesModal();
      renderCurrentView();
      showToast(`Created profile "${name}"`);
    });

    $('footer-shortcuts-btn').addEventListener('click', () => openModal('shortcuts-modal'));

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    // Global Keyboard / TV Remote Shortcuts
    document.addEventListener('keydown', (e) => {
      const playerOpen = !el.playerOverlay.classList.contains('hidden');
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

      if (e.key === 'Escape') {
        if (playerOpen) return closePlayer();
        const openModals = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'));
        if (openModals.length) closeModal(openModals[openModals.length - 1].id);
        return;
      }

      if (playerOpen && !typing) {
        if (e.key === ' ') { e.preventDefault(); if (el.videoEl.paused) el.videoEl.play(); else el.videoEl.pause(); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); el.videoEl.currentTime = Math.max(0, el.videoEl.currentTime - 10); flashFeedback('−10s'); }
        if (e.key === 'ArrowRight') { e.preventDefault(); el.videoEl.currentTime = Math.min(el.videoEl.duration || Infinity, el.videoEl.currentTime + 10); flashFeedback('+10s'); }
        if (e.key.toLowerCase() === 'm') { el.videoEl.muted = !el.videoEl.muted; flashFeedback(el.videoEl.muted ? 'Muted' : 'Unmuted'); }
        if (e.key.toLowerCase() === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else el.playerOverlay.requestFullscreen?.(); }
        return;
      }

      if (e.key === '/' && !typing) {
        e.preventDefault();
        openSearch();
      }
    });
  }

  /* ── Boot ── */
  async function init() {
    updateProfileBadge();
    initHero();
    initPlayerEvents();
    bindGlobalEvents();
    renderCurrentView();
    if (state.addons.length) {
      await hydrateAddonCatalogs();
      renderCurrentView();
    }
  }

  init();
})();
