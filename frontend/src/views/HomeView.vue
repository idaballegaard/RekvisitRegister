<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PropImage from '../components/PropImage.vue'
import {
  getAssociationDirectory,
  searchPublicProps,
  type AssociationDirectoryEntry,
  type PublicPropSearchResult,
} from '../services/association.service'
import { UnauthorizedError } from '../services/auth.service'

const router = useRouter()
const searchQuery = ref('')
const associationId = ref('')
const fromDate = ref('')
const toDate = ref('')
const hasSearched = ref(false)
const associations = ref<AssociationDirectoryEntry[]>([])
const isLoadingAssociations = ref(true)
const associationsError = ref('')
const results = ref<PublicPropSearchResult[]>([])
const isSearching = ref(false)
const searchError = ref('')
const searchValidationError = ref('')
let searchRequestId = 0

async function loadAssociations(): Promise<void> {
  isLoadingAssociations.value = true
  associationsError.value = ''
  try {
    associations.value = await getAssociationDirectory()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: '/' } })
      return
    }
    associationsError.value = error instanceof Error
      ? error.message
      : 'Foreningerne kunne ikke hentes.'
  } finally {
    isLoadingAssociations.value = false
  }
}

onMounted(loadAssociations)

async function submitSearch(): Promise<void> {
  searchValidationError.value = ''
  searchError.value = ''
  if (!searchQuery.value && !associationId.value) {
    searchValidationError.value = 'Skriv et søgeord, eller vælg en forening.'
    return
  }
  if (Boolean(fromDate.value) !== Boolean(toDate.value)) {
    searchValidationError.value = 'Vælg både fra- og til-dato for at søge på ledighed.'
    return
  }
  if (fromDate.value && toDate.value && fromDate.value > toDate.value) {
    searchValidationError.value = 'Til-datoen skal være samme dag som eller efter fra-datoen.'
    return
  }

  const requestId = ++searchRequestId
  hasSearched.value = true
  isSearching.value = true
  results.value = []
  try {
    const searchResults = await searchPublicProps({
      ...(searchQuery.value ? { q: searchQuery.value } : {}),
      ...(associationId.value ? { associationId: associationId.value } : {}),
      ...(fromDate.value ? { fromDate: fromDate.value, toDate: toDate.value } : {}),
    })
    if (requestId === searchRequestId) {
      results.value = searchResults
    }
  } catch (error) {
    if (requestId !== searchRequestId) return
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: '/' } })
      return
    }
    searchError.value = error instanceof Error
      ? error.message
      : 'Søgningen kunne ikke gennemføres.'
  } finally {
    if (requestId === searchRequestId) {
      isSearching.value = false
    }
  }
}

function resetSearch(): void {
  searchRequestId++
  searchQuery.value = ''
  associationId.value = ''
  fromDate.value = ''
  toDate.value = ''
  hasSearched.value = false
  isSearching.value = false
  results.value = []
  searchError.value = ''
  searchValidationError.value = ''
}
</script>

<template>
  <div class="flex-1 bg-white font-sans text-gray-dark">
    <main class="mx-auto w-full max-w-[1440px] px-[6.7%] pt-14 pb-10 max-[700px]:px-5 max-[700px]:pt-9">
      <header class="mb-7">
        <p class="mb-3 text-sm font-bold tracking-[0.16em] text-brand uppercase">
          Foreningernes fælles register
        </p>
        <h1 class="text-3xl leading-tight font-bold max-[540px]:text-2xl">
          Find rekvisitter til din næste forestilling
        </h1>
        <p class="mt-2 text-lg text-gray-medium max-[540px]:text-base">
          Søg på tværs af foreningerne, og find det, du mangler.
        </p>
      </header>

      <form class="max-w-[900px]" @submit.prevent="submitSearch">
        <div class="mb-4">
          <label for="prop-search" class="mb-2 block text-base font-bold">
            Hvad leder du efter?
          </label>
          <div class="flex items-end gap-3 max-[540px]:flex-col max-[540px]:items-stretch">
            <div class="relative flex-1">
              <svg
                class="absolute top-1/2 left-5 size-5 -translate-y-1/2 text-gray-medium"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                aria-hidden="true"
              >
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                id="prop-search"
                v-model.trim="searchQuery"
                class="h-14 w-full rounded-md border border-gray-light bg-white pr-4 pl-14 text-lg focus-visible:outline-2 focus-visible:outline-brand"
                type="search"
                autocomplete="off"
                placeholder="Søg fx efter en stol, kuffert eller lampe"
              />
            </div>
            <button
              class="h-14 shrink-0 rounded-md bg-brand px-8 text-lg font-bold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-70 max-[540px]:w-full"
              type="submit"
              :disabled="isSearching"
              :aria-busy="isSearching"
            >
              {{ isSearching ? 'Søger…' : 'Søg' }}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
          <label class="grid gap-2 text-base font-bold" for="association-filter">
            Forening
            <select
              id="association-filter"
              v-model="associationId"
              :disabled="isLoadingAssociations || !!associationsError"
              :aria-busy="isLoadingAssociations"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
            >
              <option value="">Alle foreninger</option>
              <option v-if="isLoadingAssociations" value="" disabled>Henter foreninger…</option>
              <option
                v-for="association in associations"
                :key="association.id"
                :value="association.id"
              >
                {{ association.name }}
              </option>
            </select>
          </label>
          <label class="grid gap-2 text-base font-bold" for="from-date">
            <span>Fra dato <span class="font-normal text-gray-medium">(valgfrit)</span></span>
            <input
              id="from-date"
              v-model="fromDate"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
              type="date"
            />
          </label>
          <label class="grid gap-2 text-base font-bold" for="to-date">
            <span>Til dato <span class="font-normal text-gray-medium">(valgfrit)</span></span>
            <input
              id="to-date"
              v-model="toDate"
              class="h-[50px] w-full rounded-md border border-gray-light bg-white px-4 font-normal focus-visible:outline-2 focus-visible:outline-brand"
              type="date"
            />
          </label>
        </div>
        <p v-if="searchValidationError" class="mt-3 text-sm text-brand" role="alert">
          {{ searchValidationError }}
        </p>
        <p v-if="associationsError" class="mt-3 flex items-center gap-3 text-sm text-brand" role="alert">
          <span>{{ associationsError }}</span>
          <button
            class="cursor-pointer border-0 bg-transparent p-0 text-brand underline underline-offset-2"
            type="button"
            @click="loadAssociations"
          >
            Prøv igen
          </button>
        </p>

        <div class="mt-4 flex items-center justify-between gap-4 text-sm text-gray-medium max-[540px]:items-start">
          <p>Vælg begge datoer for kun at se rekvisitter, der er ledige i perioden.</p>
          <button
            class="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            type="button"
            @click="resetSearch"
          >
            Nulstil
          </button>
        </div>
      </form>

      <section class="mt-10 border-t border-[#e2e0e0] pt-8" aria-labelledby="results-heading">
        <h2 id="results-heading" class="sr-only">Søgeresultater</h2>
        <p v-if="isSearching" class="py-8 text-center text-base text-gray-medium" role="status">
          Søger efter rekvisitter…
        </p>
        <p v-else-if="searchError" class="py-8 text-center text-base text-brand" role="alert">
          {{ searchError }}
        </p>
        <p v-else-if="hasSearched && results.length === 0" class="py-8 text-center text-base text-gray-medium" role="status">
          Ingen rekvisitter matcher søgningen.
        </p>
        <div v-else-if="hasSearched" aria-live="polite">
          <p v-if="results.length === 50" class="mb-5 text-base text-gray-medium">
            Viser de første 50 resultater.
          </p>
          <p v-else class="mb-5 text-base text-gray-medium">
            {{ results.length }} {{ results.length === 1 ? 'rekvisit fundet' : 'rekvisitter fundet' }}
          </p>
          <ul
            class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            aria-label="Søgeresultater"
          >
            <li
              v-for="prop in results"
              :key="prop.id"
              class="overflow-hidden rounded-lg border border-[#e2e0e0] bg-white"
            >
              <article>
                <div
                  class="flex h-[120px] items-center justify-center overflow-hidden bg-[#f4f2ef]"
                  :role="prop.imageIds[0] ? undefined : 'img'"
                  :aria-label="prop.imageIds[0] ? undefined : `Intet billede af ${prop.name}`"
                >
                  <PropImage
                    v-if="prop.imageIds[0]"
                    :prop-id="prop.id"
                    :image-id="prop.imageIds[0]"
                    :alt="`Billede af ${prop.name}`"
                    fit="cover"
                    source="search"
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
                  <h3 class="text-lg font-bold">{{ prop.name }}</h3>
                  <p class="mt-2 line-clamp-2 text-base leading-6 text-gray-medium">
                    {{ prop.description || 'Ingen beskrivelse' }}
                  </p>
                  <p class="mt-3 text-sm text-gray-medium">{{ prop.association.name }}</p>
                </div>
              </article>
            </li>
          </ul>
        </div>
        <p v-else class="py-8 text-center text-base text-gray-medium">
          Rekvisitter på tværs af foreningerne vises her.
        </p>
      </section>
    </main>
  </div>
</template>
