<script setup lang="ts">
import { FileViewer, type FileViewerOptions } from '@file-viewer/vue3'
import officePreset from '@file-viewer/preset-office'
import litePreset from '@file-viewer/preset-lite'

defineProps<{ file: File; expanded?: boolean }>()

const options: FileViewerOptions = {
  preset: [officePreset, litePreset],
  theme: 'light'
}
</script>

<template>
  <div
    class="viewer-box"
    :class="{ 'viewer-box--expanded': expanded }"
  >
    <FileViewer :file="file" :options="options" />
  </div>
</template>

<style scoped>
.viewer-box {
  height: 80vh;
  min-height: 0;
}

.viewer-box--expanded {
  height: 100%;
}
</style>
