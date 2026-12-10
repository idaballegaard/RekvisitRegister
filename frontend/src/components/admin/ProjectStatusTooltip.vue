<script setup lang="ts">
import { computed, ref, useId } from 'vue'

defineProps<{ label: string, description: string, colorClasses: string }>()
const tooltipId = useId()
const hovered = ref(false)
const focused = ref(false)
const dismissed = ref(false)
const visible = computed(() => (hovered.value || focused.value) && !dismissed.value)
</script>

<template>
  <div
    class="relative w-fit"
    @mouseenter="hovered = true; dismissed = false"
    @mouseleave="hovered = false"
  >
    <span role="status">
      <button
        type="button"
        class="cursor-help rounded px-3 py-2 text-left text-xs leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        :class="colorClasses"
        :aria-describedby="visible ? tooltipId : undefined"
        @focus="focused = true; dismissed = false"
        @blur="focused = false"
        @click="dismissed = false"
        @keydown.esc="dismissed = true"
      >{{ label }}</button>
    </span>
    <span
      v-if="visible"
      :id="tooltipId"
      role="tooltip"
      class="absolute bottom-full left-0 z-10 w-64 max-w-[calc(100vw-2rem)] pb-2 md:right-0 md:left-auto"
    ><span class="block rounded border border-[#e2e0e0] bg-white px-3 py-2 text-left text-xs leading-5 font-normal text-gray-dark shadow-md">{{ description }}</span></span>
  </div>
</template>
