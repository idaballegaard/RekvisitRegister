<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{ name: string, isSaving: boolean, error: string, mustRefresh: boolean }>()
const emit = defineEmits<{ cancel: [], confirm: [], refresh: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)

function dismiss(): void {
  if (props.isSaving) return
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
    aria-labelledby="complete-project-title" aria-describedby="complete-project-description"
    @cancel.prevent="dismiss">
    <h2 id="complete-project-title" class="text-xl font-bold text-brand">Afslut projekt?</h2>
    <p id="complete-project-description" class="mt-3 leading-6">
      Vil du afslutte <span class="font-semibold">"{{ name }}"</span>? Projektet flyttes til afsluttede projekter og kan stadig redigeres og ses med sin rekvisitliste. Det er endnu ikke muligt at genaktivere projektet.
      Eksisterende reservationer fortsætter i deres reserverede perioder, og lån og låneanmodninger fortsætter uændret.
      Der kan ikke tilføjes nye rekvisitter eller reservationer til et afsluttet projekt.
    </p>
    <p v-if="error" class="mt-4 text-brand" role="alert">{{ error }}</p>
    <div class="mt-6 flex flex-wrap justify-end gap-3">
      <button ref="cancelButton" type="button" :disabled="isSaving" class="h-10 rounded border border-gray-light px-4 text-sm font-semibold hover:bg-gray-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        @click="dismiss">{{ mustRefresh ? 'Opdatér projektet' : 'Annuller' }}</button>
      <button type="button" :disabled="isSaving || mustRefresh" class="h-10 rounded bg-brand px-4 text-sm font-semibold text-white hover:bg-[#7d0202] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        @click="emit('confirm')">{{ isSaving ? 'Afslutter…' : 'Afslut projekt' }}</button>
    </div>
  </dialog>
</template>
