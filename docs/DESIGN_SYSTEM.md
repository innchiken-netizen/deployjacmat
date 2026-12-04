# JACMAT V4 — App-first design
Baseline: merged V3 main cd35d200cd69b8d1ddc1b662e45af87822f4bc4a. Preserve official photos, logo, existing Vite MPA, current API and cart state.
Tokens: #f7f7f5 canvas, #101010 ink, #fff surface, #f2f2f0 photo, #e8e8e5 line. Existing Plus Jakarta Sans / Inter / Instrument Serif typography retained for editorial continuity.
Responsive: two-column mobile, three-column tablet, existing desktop grid; 16px gutters and safe area dock. Focused product screens have a separate mobile purchase bar.
Guest favorites: local device only; shop route view=favorites. Account dialog explicitly reports unavailable authentication rather than simulating it. Existing backend catalog still uses legacy API; V3 SQL foundations are preserved, not wired into runtime.
PWA: network-only service worker, offline error page, SVG icon using original logo. Installability on iOS/Android requires actual device validation.
Preview checkout: block known order submission and order-specific WhatsApp actions; no live customer testing.
Motion: CSS transforms and opacity, reduced-motion fallback.
