package com.nuvio.app.features.home.components

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

internal fun homeSectionHorizontalPaddingForWidth(maxWidthDp: Float): Dp =
    when {
        maxWidthDp >= 1440f -> 48.dp
        maxWidthDp >= 1024f -> 36.dp
        maxWidthDp >= 768f -> 28.dp
        else -> 20.dp
    }