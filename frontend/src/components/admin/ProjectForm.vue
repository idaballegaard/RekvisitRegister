<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import StyledDatePicker from '../StyledDatePicker.vue'

const emit = defineEmits<{ cancel: [] }>()
const heading = ref<HTMLElement | null>(null)
const form = reactive({ name: '', description: '', startDate: '', endDate: '' })

onMounted(() => heading.value?.focus())
</script>

<template>
  <section class="py-10" aria-labelledby="create-project-heading">
    <button type="button" class="mb-8 font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel')">
      ← Tilbage til projekter
    </button>
    <h2 id="create-project-heading" ref="heading" tabindex="-1" class="text-2xl font-bold text-brand">
      Opret projekt
    </h2>
    <p class="mt-3 text-gray-medium">Udfyld oplysningerne om foreningens projekt.</p>
    <p id="project-creation-info" class="mt-4 text-gray-medium">
      Det er endnu ikke muligt at gemme projektet. Indtastede oplysninger bliver ikke gemt.
    </p>

    <form class="mt-6 grid max-w-3xl gap-5" aria-describedby="project-creation-info" @submit.prevent>
      <div class="grid gap-2">
        <label for="project-name" class="text-base text-gray-medium">Navn</label>
        <input id="project-name" v-model="form.name" required
          class="h-11 rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" />
      </div>
      <div class="grid gap-2">
        <label for="project-description" class="text-base text-gray-medium">Beskrivelse</label>
        <textarea id="project-description" v-model="form.description"
          class="min-h-24 rounded border border-gray-light p-3 text-base focus-visible:outline-2 focus-visible:outline-brand" />
      </div>
      <div class="grid grid-cols-2 gap-4 max-[540px]:grid-cols-1">
        <div class="grid gap-2">
          <label for="project-start-date" class="text-base text-gray-medium">Startdato</label>
          <StyledDatePicker id="project-start-date" v-model="form.startDate" label="Startdato" required />
        </div>
        <div class="grid gap-2">
          <label for="project-end-date" class="text-base text-gray-medium">Slutdato</label>
          <StyledDatePicker id="project-end-date" v-model="form.endDate" label="Slutdato" :min="form.startDate" required />
        </div>
      </div>
      <div class="flex flex-wrap gap-3">
        <button type="submit" disabled title="Det er endnu ikke muligt at gemme projekter" class="cursor-not-allowed rounded bg-gray-200 px-5 py-3 font-semibold text-gray-medium">
          Opret projekt
        </button>
        <button type="button" class="rounded border border-brand px-5 py-3 font-semibold text-brand hover:bg-[#f5eded] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel')">
          Annuller
        </button>
      </div>
    </form>
  </section>
</template>
