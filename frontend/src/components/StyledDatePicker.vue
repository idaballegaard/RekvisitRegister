<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import flatpickr from 'flatpickr'
import { Danish } from 'flatpickr/dist/l10n/da'
import type { Instance } from 'flatpickr/dist/types/instance'
import 'flatpickr/dist/flatpickr.css'

const props = withDefaults(defineProps<{
  id: string
  label: string
  modelValue: string
  min?: string
  today?: string
  disabled?: boolean
  required?: boolean
  size?: 'small' | 'medium'
  clearOnMinChange?: boolean
}>(), {
  min: '',
  today: '',
  disabled: false,
  required: false,
  size: 'small',
  clearOnMinChange: false,
})
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:editing': [value: boolean]
}>()
const input = ref<HTMLInputElement | null>(null)
const isOpen = ref(false)
const error = ref('')
let picker: Instance | undefined
let editing = false

function parseDate(value: string, format: string): Date | undefined {
  const match = format === 'Y-m-d'
    ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    : /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value)
  if (!match) return undefined
  const year = Number(format === 'Y-m-d' ? match[1] : match[3])
  const month = Number(match[2])
  const day = Number(format === 'Y-m-d' ? match[3] : match[1])
  const date = new Date(0)
  date.setFullYear(year, month - 1, day)
  date.setHours(0, 0, 0, 0)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : undefined
}

onMounted(() => {
  if (!input.value) return
  picker = flatpickr(input.value, {
    locale: Danish,
    dateFormat: 'd.m.Y',
    ariaDateFormat: 'j. F Y',
    parseDate: (value, format) => parseDate(value, format) ?? new Date(Number.NaN),
    allowInput: true,
    disableMobile: true,
    minDate: parseDate(props.min, 'Y-m-d'),
    now: props.today ? parseDate(props.today, 'Y-m-d') : undefined,
    defaultDate: props.modelValue ? parseDate(props.modelValue, 'Y-m-d') : undefined,
    onReady: (_dates, _value, instance) => {
      instance.calendarContainer.classList.add('styled-calendar')
      instance.calendarContainer.id = `${props.id}-calendar`
      instance.calendarContainer.setAttribute('role', 'group')
      instance.calendarContainer.setAttribute('aria-label', `Vælg ${props.label.toLowerCase()}`)
    },
    onOpen: () => { isOpen.value = true },
    onClose: () => { isOpen.value = false },
    onChange: (dates, _value, instance) => {
      editing = false
      error.value = ''
      input.value?.setCustomValidity('')
      emit('update:modelValue', dates[0] ? instance.formatDate(dates[0], 'Y-m-d') : '')
      emit('update:editing', false)
    },
  })
  document.addEventListener('pointerdown', onDocumentPointerdown, true)
})

watch(() => props.modelValue, (value) => {
  if (!picker || editing) return
  const selected = picker.selectedDates[0]
  if ((selected ? picker.formatDate(selected, 'Y-m-d') : '') !== value) {
    if (value) picker.setDate(value, false, 'Y-m-d')
    else picker.clear(false)
  }
})

watch(() => props.min, (value) => {
  if (!picker) return
  const previousText = input.value?.value ?? ''
  picker.set('minDate', parseDate(value, 'Y-m-d'))
  if (editing) {
    if (input.value) input.value.value = previousText
    const message = inputError()
    input.value?.setCustomValidity(message)
    if (message) error.value = message
    return
  }
  const selectedDate = parseDate(props.modelValue, 'Y-m-d')
  const minimum = parseDate(value, 'Y-m-d')
  if (selectedDate && minimum && selectedDate < minimum) {
    if (props.clearOnMinChange) {
      emit('update:modelValue', '')
      error.value = 'Vælg en dato, der ikke ligger før fra dato.'
    } else if (input.value) {
      input.value.value = previousText
      error.value = 'Datoen ligger før den tidligst mulige dato.'
      input.value.setCustomValidity(error.value)
    }
  } else if (selectedDate) {
    picker.setDate(selectedDate, false)
    error.value = ''
    input.value?.setCustomValidity('')
  }
})

watch(() => props.disabled, (disabled) => {
  if (disabled) picker?.close()
})

watch(() => props.today, (value) => {
  const date = parseDate(value, 'Y-m-d')
  if (picker && date) {
    picker.now = date
    picker.redraw()
  }
})

function onInput(): void {
  const value = input.value?.value.trim() ?? ''
  const date = parseDate(value, 'd.m.Y')
  const minimum = parseDate(props.min, 'Y-m-d')
  input.value?.setCustomValidity(value && (!date || (minimum && date < minimum))
    ? 'Indtast en gyldig dato inden for den tilladte periode.'
    : '')
  const selected = picker?.selectedDates[0]
  if (picker && selected && input.value?.value === picker.formatDate(selected, 'd.m.Y')) {
    if (editing) emit('update:modelValue', picker.formatDate(selected, 'Y-m-d'))
    editing = false
    emit('update:editing', false)
    error.value = ''
    return
  }
  error.value = ''
  editing = !!input.value?.value || !!selected
  emit('update:editing', editing)
  emit('update:modelValue', '')
}

function inputError(): string {
  const value = input.value?.value.trim() ?? ''
  if (!value) return ''
  const date = parseDate(value, 'd.m.Y')
  const minimum = parseDate(props.min, 'Y-m-d')
  if (!date) return 'Indtast en gyldig dato som dd.mm.åååå.'
  if (minimum && date < minimum) return 'Datoen ligger før den tidligst mulige dato.'
  return ''
}

function validateInput(event: Event): void {
  error.value = inputError()
  input.value?.setCustomValidity(error.value)
  if (error.value) {
    picker?.close()
    event.stopImmediatePropagation()
    if (event.cancelable) event.preventDefault()
  }
}

function onDocumentPointerdown(event: PointerEvent): void {
  if (!picker?.isOpen || !editing || !(event.target instanceof Node)) return
  if (event.target === input.value || picker.calendarContainer.contains(event.target)) return
  const message = inputError()
  if (message) {
    error.value = message
    input.value?.setCustomValidity(message)
    picker.close()
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && editing) validateInput(event)
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerdown, true)
  picker?.destroy()
})
</script>

<template>
  <div class="relative min-w-0">
    <input
      :id="id"
      ref="input"
      type="text"
      inputmode="numeric"
      placeholder="dd.mm.åååå"
      autocomplete="off"
      :disabled="disabled"
      :aria-label="label"
      :aria-invalid="!!error || undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
      :required="required"
      class="w-full rounded-md border border-gray-light bg-white pr-11 pl-3 text-base font-normal hover:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-70"
      :class="size === 'medium' ? 'h-[50px]' : 'h-control'"
      @input="onInput"
      @blur.capture="validateInput"
      @keydown.capture="onKeydown"
      @invalid="validateInput"
    />
    <button
      type="button"
      :disabled="disabled"
      :aria-label="`Åbn kalender for ${label.toLowerCase()}`"
      :aria-expanded="isOpen"
      :aria-controls="`${id}-calendar`"
      class="absolute top-0 right-0 grid w-11 place-items-center text-gray-medium hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed"
      :class="size === 'medium' ? 'h-[50px]' : 'h-control'"
      @click="picker?.toggle()"
    >
      <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
      </svg>
    </button>
    <p v-if="error" :id="`${id}-error`" role="alert" class="mt-1 text-sm font-normal text-brand">
      {{ error }}
    </p>
  </div>
</template>

<style>
.styled-calendar.flatpickr-calendar {
  width: 220px;
  padding-bottom: 8px;
  border: 1px solid #9c9999;
  border-radius: 0.375rem;
  box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1);
  font-family: Arial, Helvetica, sans-serif;
  font-size: 12px;
}

.styled-calendar .flatpickr-current-month {
  font-size: 14px;
}

.styled-calendar .flatpickr-weekdays,
.styled-calendar .flatpickr-innerContainer {
  padding-inline: 10px;
}

.styled-calendar .flatpickr-days,
.styled-calendar .dayContainer {
  width: 100%;
}

.styled-calendar .dayContainer {
  min-width: 100%;
  max-width: 100%;
}

.styled-calendar .flatpickr-day {
  height: 28px;
  line-height: 28px;
}

.styled-calendar .flatpickr-day.selected,
.styled-calendar .flatpickr-day.selected:hover,
.styled-calendar .flatpickr-day.selected:focus {
  background: #990303;
  border-color: #990303;
  color: white;
}

.styled-calendar .flatpickr-day.today {
  border-color: #990303;
}

.styled-calendar .flatpickr-day:not(.selected):not(.flatpickr-disabled):hover,
.styled-calendar .flatpickr-day:not(.selected):not(.flatpickr-disabled):focus {
  background: #f4f2ef;
  border-color: #f4f2ef;
  color: #990303;
}

.styled-calendar .flatpickr-months .flatpickr-prev-month:hover svg,
.styled-calendar .flatpickr-months .flatpickr-next-month:hover svg {
  fill: #990303;
}
</style>
