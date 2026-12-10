<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export interface StyledDropdownOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  id: string
  label: string
  modelValue: string
  options: StyledDropdownOption[]
  disabled?: boolean
  busy?: boolean
  required?: boolean
  size?: 'small' | 'medium'
}>(), {
  disabled: false,
  busy: false,
  required: false,
  size: 'small',
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const isOpen = ref(false)
const isInvalid = ref(false)
const activeIndex = ref(0)
const selectedOption = computed(() => props.options.find(({ value }) => value === props.modelValue))
const listboxId = computed(() => `${props.id}-options`)
const activeOptionId = computed(() => `${props.id}-option-${activeIndex.value}`)

function open(): void {
  if (props.disabled || props.options.length === 0) return
  activeIndex.value = Math.max(0, props.options.findIndex(({ value }) => value === props.modelValue))
  isOpen.value = true
}

function close(): void {
  isOpen.value = false
}

function selectOption(index: number): void {
  const option = props.options[index]
  if (!option || option.disabled) return
  emit('update:modelValue', option.value)
  isInvalid.value = false
  close()
}

function moveActiveOption(direction: 1 | -1): void {
  for (let attempts = 0; attempts < props.options.length; attempts++) {
    activeIndex.value = (activeIndex.value + direction + props.options.length) % props.options.length
    if (!props.options[activeIndex.value]?.disabled) return
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (props.disabled) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!isOpen.value) {
      open()
      return
    }
    moveActiveOption(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Home' && isOpen.value) {
    event.preventDefault()
    activeIndex.value = props.options.findIndex((option) => !option.disabled)
  } else if (event.key === 'End' && isOpen.value) {
    event.preventDefault()
    for (let index = props.options.length - 1; index >= 0; index--) {
      if (!props.options[index]?.disabled) {
        activeIndex.value = index
        break
      }
    }
  } else if ((event.key === 'Enter' || event.key === ' ') && isOpen.value) {
    event.preventDefault()
    selectOption(activeIndex.value)
  } else if (event.key === 'Escape' && isOpen.value) {
    event.preventDefault()
    close()
  } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const start = isOpen.value ? activeIndex.value : props.options.findIndex(({ value }) => value === props.modelValue)
    const next = props.options.findIndex((option, index) => (
      index > start && !option.disabled && option.label.toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase())
    ))
    const wrapped = next < 0
      ? props.options.findIndex((option) => !option.disabled && option.label.toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()))
      : next
    if (wrapped >= 0) {
      event.preventDefault()
      activeIndex.value = wrapped
      if (!isOpen.value) selectOption(wrapped)
    }
  }
}

function onInvalid(): void {
  isInvalid.value = true
  button.value?.focus()
}

function onDocumentPointerdown(event: PointerEvent): void {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) {
    close()
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerdown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerdown))
</script>

<template>
  <div ref="root" class="relative min-w-0">
    <button
      :id="id"
      ref="button"
      class="flex w-full items-center justify-between gap-3 rounded-md border bg-white px-4 text-left font-normal transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-[#f4f2ef] disabled:text-gray-medium"
      :class="[
        size === 'medium' ? 'h-[50px]' : 'h-control',
        isOpen ? 'border-brand ring-1 ring-brand' : isInvalid ? 'border-brand' : 'border-gray-light',
      ]"
      type="button"
      role="combobox"
      :aria-label="label"
      aria-haspopup="listbox"
      :aria-controls="listboxId"
      :aria-expanded="isOpen"
      :aria-activedescendant="isOpen ? activeOptionId : undefined"
      :aria-busy="busy || undefined"
      :aria-required="required || undefined"
      :aria-invalid="isInvalid || undefined"
      :disabled="disabled"
      @click="isOpen ? close() : open()"
      @keydown="onKeydown"
    >
      <span class="min-w-0 truncate">{{ selectedOption?.label ?? 'Vælg…' }}</span>
      <svg
        class="size-4 shrink-0 text-gray-medium transition-transform"
        :class="{ 'rotate-180': isOpen }"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <path d="m5 7.5 5 5 5-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <select
      class="pointer-events-none absolute size-px overflow-hidden opacity-0"
      :value="modelValue"
      :disabled="disabled"
      :required="required"
      tabindex="-1"
      aria-hidden="true"
      @invalid.prevent="onInvalid"
    >
      <option
        v-for="option in options"
        :key="option.value || 'empty'"
        :value="option.value"
        :disabled="option.disabled"
      >
        {{ option.label }}
      </option>
    </select>
    <ul
      v-if="isOpen"
      :id="listboxId"
      class="absolute z-20 mt-2 max-h-60 w-full overflow-y-auto rounded-md border border-gray-light bg-white py-1 shadow-lg"
      role="listbox"
      :aria-label="label"
    >
      <li
        v-for="(option, index) in options"
        :id="`${id}-option-${index}`"
        :key="option.value || 'empty'"
        class="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-base font-normal transition-colors"
        :class="[
          option.disabled ? 'cursor-not-allowed text-gray-medium' : 'cursor-pointer',
          index === activeIndex ? 'bg-dropdown-hover text-brand' : 'text-gray-dark hover:bg-dropdown-hover',
          option.value === modelValue ? 'font-semibold' : '',
        ]"
        role="option"
        :aria-selected="option.value === modelValue"
        :aria-disabled="option.disabled || undefined"
        @mouseenter="!option.disabled && (activeIndex = index)"
        @mousedown.prevent
        @click="selectOption(index)"
      >
        <span>{{ option.label }}</span>
        <svg
          v-if="option.value === modelValue"
          class="size-4 shrink-0 text-brand"
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
        >
          <path d="m4 10 4 4 8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </li>
    </ul>
  </div>
</template>
