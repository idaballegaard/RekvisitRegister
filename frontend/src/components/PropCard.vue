<script setup lang="ts">
import PropImage from './PropImage.vue'

const props = withDefaults(
  defineProps<{
    propId: string
    name: string
    description: string
    imageId?: string
    imageSource?: 'association' | 'search'
    associationName?: string
    imagePlaceholderLabel?: string
    clickable?: boolean
  }>(),
  {
    imageId: '',
    imageSource: 'association',
    associationName: '',
    imagePlaceholderLabel: '',
    clickable: false,
  },
)
const emit = defineEmits<{ select: [] }>()

function selectProp(): void {
  if (props.clickable) emit('select')
}
</script>

<template>
  <component
    :is="clickable ? 'button' : 'article'"
    class="group flex h-full w-full flex-col overflow-hidden rounded-lg border border-[#e2e0e0] bg-white"
    :class="clickable ? 'cursor-pointer text-left transition duration-200 hover:border-brand hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand' : ''"
    :type="clickable ? 'button' : undefined"
    :aria-label="clickable ? `Åbn rekvisit ${name}` : undefined"
    @click="selectProp"
  >
    <div
      class="flex h-[120px] w-full shrink-0 items-center justify-center overflow-hidden bg-[#f4f2ef]"
      :role="imageId ? undefined : 'img'"
      :aria-label="imageId ? undefined : imagePlaceholderLabel || `Intet billede af ${name}`"
    >
      <PropImage
        v-if="imageId"
        :prop-id="propId"
        :image-id="imageId"
        :alt="`Billede af ${name}`"
        fit="cover"
        :source="imageSource"
      />
      <svg
        v-else
        class="size-6 text-[#a39789]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        aria-hidden="true"
      >
        <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
        <circle cx="8.5" cy="9" r="1.5" />
        <path d="m20.5 15-5-5L6 19.5" />
      </svg>
    </div>
    <div class="p-4">
      <h3 class="text-[18px] leading-[1.4] font-bold">{{ name }}</h3>
      <p class="mt-2 line-clamp-2 text-[16px] leading-6 text-gray-medium">
        {{ description || 'Ingen beskrivelse' }}
      </p>
      <p v-if="associationName" class="mt-3 text-[14px] leading-5 text-gray-medium">
        {{ associationName }}
      </p>
    </div>
  </component>
</template>
