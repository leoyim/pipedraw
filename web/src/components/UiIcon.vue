<script setup lang="ts">
// 轻量图标组件（feather 风格线条图标，无外部依赖）
const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 14 });

const paths: Record<string, string> = {
  flow: 'M4 6h9M4 12h13M4 18h7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  check: 'M20 6L9 17l-5-5',
  measure: 'M9 3h6M10 3v5l-6 11h16l-6-11V3M7 15h10',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  swap: 'M8 3L4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4',
  parallel: 'M6 3v18M18 3v18M6 12h12',
  branch: 'M6 3v12M18 6m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M6 21m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 9a9 9 0 0 1-9 9',
  post: 'M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
  up: 'M18 15l-6-6-6 6',
  down: 'M6 9l6 6 6-6',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  zap: 'M13 2L3 14h9l-1 8 10-12h-9l1-8',
  play: 'M5 3l14 9-14 9V3',
  layers: 'M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  minus: 'M5 12h14',
  maximize: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22',
  pin: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  pinOff: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2zM2 2l20 20',
  palette: 'M12 22a10 10 0 0 1 0-20 10 10 0 0 1 10 10c0 1.1-.9 2-2 2h-2a2 2 0 0 0-2 2v1a2 2 0 0 1-2 2zM8 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM11 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM16 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  droplet: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
};
</script>

<template>
  <svg :width="props.size" :height="props.size" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[props.name] ?? ''" />
  </svg>
</template>
