<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{ name: string, busy: boolean, error: string, mustRefresh: boolean, external?: boolean }>()
const emit = defineEmits<{ cancel: [], confirm: [], refresh: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)

function dismiss(): void {
  if (props.busy) return
  if (props.mustRefresh) emit('refresh')
  else emit('cancel')
}

onMounted(() => {
  dialog.value?.showModal()
  cancelButton.value?.focus()
})
</script>

<template>
  <dialog ref="dialog" class="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-white p-6 text-gray-dark shadow-xl backdrop:bg-gray-dark/60"
    aria-labelledby="remove-project-prop-title" aria-describedby="remove-project-prop-description" @cancel.prevent="dismiss">
    <h2 id="remove-project-prop-title" class="text-xl font-bold text-brand">Fjern fra rekvisitlisten?</h2>
    <p id="remove-project-prop-description" class="mt-3 leading-6">
      Vil du fjerne <span class="font-semibold">"{{ name }}"</span> fra projektets rekvisitliste?
      <template v-if="external">Koblingen til projektet fjernes, men låneanmodningen eller lånet fortsætter og kan stadig ses under Lån.</template>
      <template v-else>En reservation knyttet til dette projekt fjernes også. Rekvisitten, andre reservationer og lån ændres ikke.</template>
    </p>
    <p v-if="error" class="mt-4 text-brand" role="alert">{{ error }}</p>
    <div class="mt-6 flex flex-wrap justify-end gap-3">
      <button ref="cancelButton" type="button" :disabled="busy" class="h-10 rounded border border-gray-light px-4 text-sm font-semibold hover:bg-gray-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        @click="dismiss">{{ mustRefresh ? 'Opdatér rekvisitlisten' : 'Annuller' }}</button>
      <button type="button" :disabled="busy || mustRefresh" class="h-10 rounded bg-brand px-4 text-sm font-semibold text-white hover:bg-[#7d0202] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        @click="emit('confirm')">{{ busy ? 'Fjerner…' : 'Fjern fra listen' }}</button>
    </div>
  </dialog>
</template>
