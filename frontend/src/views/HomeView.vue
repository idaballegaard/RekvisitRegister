<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import StyledDropdown from '../components/StyledDropdown.vue'
import StyledDatePicker from '../components/StyledDatePicker.vue'
import PropCard from '../components/PropCard.vue'
import {
  getAssociationDirectory,
  getRecentPublicProps,
  searchPublicProps,
  type AssociationDirectoryEntry,
  type PublicPropSearchResult,
} from '../services/association.service'
import { hasAccessToken, UnauthorizedError } from '../services/auth.service'

const router = useRouter()
const searchQuery = ref('')
const associationId = ref('')
const fromDate = ref('')
const toDate = ref('')
const datePickerResetKey = ref(0)
const hasSearched = ref(false)
const associations = ref<AssociationDirectoryEntry[]>([])
const associationOptions = computed(() => [
  { value: '', label: 'Alle foreninger' },
  ...associations.value.map(({ id, name }) => ({ value: id, label: name })),
])
const isLoadingAssociations = ref(true)
const associationsError = ref('')
const results = ref<PublicPropSearchResult[]>([])
const isSearching = ref(false)
const searchError = ref('')
const searchValidationError = ref('')
const recentResults = ref<PublicPropSearchResult[]>([])
const isLoadingRecent = ref(true)
const recentError = ref('')
const fromDateEditing = ref(false)
const toDateEditing = ref(false)
const isSearchScheduled = ref(false)
const SEARCH_DELAY_MS = 500
let searchRequestId = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined
let isUnmounted = false
const searchControllers = new Set<AbortController>()

const dateValidationError = computed(() => {
  if (fromDateEditing.value || toDateEditing.value) {
    return 'Indtast gyldige fra- og til-datoer.'
  }
  if (Boolean(fromDate.value) !== Boolean(toDate.value)) {
    return 'Vælg både fra- og til-dato for at søge på ledighed.'
  }
  if (fromDate.value && toDate.value && fromDate.value > toDate.value) {
    return 'Til-datoen skal være samme dag som eller efter fra-datoen.'
  }
  return ''
})

async function loadRecent(): Promise<void> {
  isLoadingRecent.value = true
  recentError.value = ''
  try {
    recentResults.value = await getRecentPublicProps()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: '/' } })
      return
    }
    recentError.value = error instanceof Error ? error.message : 'Rekvisitterne kunne ikke hentes.'
  } finally {
    isLoadingRecent.value = false
  }
}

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

onMounted(() => {
  void loadAssociations()
  void loadRecent()
})

function cancelScheduledSearch(): void {
  if (searchTimer !== undefined) clearTimeout(searchTimer)
  searchTimer = undefined
  isSearchScheduled.value = false
}

watch(
  [searchQuery, associationId, fromDate, toDate, fromDateEditing, toDateEditing],
  () => {
    cancelScheduledSearch()
    searchRequestId++
    isSearching.value = false
    searchError.value = ''
    searchValidationError.value = ''
    results.value = []

    const hasSearch = Boolean(searchQuery.value || associationId.value)
    hasSearched.value = hasSearch && !dateValidationError.value
    if (!hasSearched.value) return

    isSearchScheduled.value = true
    searchTimer = setTimeout(() => {
      searchTimer = undefined
      void submitSearch()
    }, SEARCH_DELAY_MS)
  },
  { flush: 'sync' },
)

onBeforeUnmount(() => {
  isUnmounted = true
  cancelScheduledSearch()
  for (const controller of searchControllers) controller.abort()
  searchRequestId++
})

async function submitSearch(): Promise<void> {
  cancelScheduledSearch()
  searchValidationError.value = ''
  searchError.value = ''
  if (!searchQuery.value && !associationId.value) {
    searchValidationError.value = 'Skriv et søgeord, eller vælg en forening.'
    return
  }
  if (dateValidationError.value) {
    searchValidationError.value = dateValidationError.value
    return
  }

  const requestId = ++searchRequestId
  const controller = new AbortController()
  searchControllers.add(controller)
  hasSearched.value = true
  isSearching.value = true
  results.value = []
  try {
    const searchResults = await searchPublicProps({
      ...(searchQuery.value ? { q: searchQuery.value } : {}),
      ...(associationId.value ? { associationId: associationId.value } : {}),
      ...(fromDate.value ? { fromDate: fromDate.value, toDate: toDate.value } : {}),
    }, controller.signal)
    if (requestId === searchRequestId) {
      results.value = searchResults
    }
  } catch (error) {
    if (isUnmounted) return
    if (error instanceof UnauthorizedError && !hasAccessToken()) {
      await router.replace({ name: 'login', query: { redirect: '/' } })
      return
    }
    if (requestId !== searchRequestId) return
    if (error instanceof UnauthorizedError) {
      searchError.value = 'Din session er ændret. Prøv at søge igen.'
      return
    }
    searchError.value = error instanceof Error
      ? error.message
      : 'Søgningen kunne ikke gennemføres.'
  } finally {
    searchControllers.delete(controller)
    if (requestId === searchRequestId) {
      isSearching.value = false
    }
  }
}

function openProp(propId: string): void {
  void router.push({ name: 'search-prop-detail', params: { propId } })
}

function resetSearch(): void {
  cancelScheduledSearch()
  searchRequestId++
  searchQuery.value = ''
  associationId.value = ''
  fromDate.value = ''
  toDate.value = ''
  fromDateEditing.value = false
  toDateEditing.value = false
  datePickerResetKey.value++
  hasSearched.value = false
  isSearching.value = false
  results.value = []
  searchError.value = ''
  searchValidationError.value = ''
}
</script>

<template>
  <div class="flex-1 bg-white font-sans text-gray-dark">
    <main class="mx-auto w-full max-w-[1440px] px-5 pt-14 pb-10 sm:px-8 max-[700px]:pt-9">
      <header class="mb-8 sm:mb-10">
        <p class="mb-3 text-sm font-bold tracking-[0.16em] text-brand uppercase">
          Foreningernes fælles register
        </p>
        <h1 class="text-[2.5rem] leading-tight font-bold max-[540px]:text-[2rem]">
          Find rekvisitter til din næste forestilling
        </h1>
        <p class="mt-2 text-lg text-gray-medium max-[540px]:text-base">
          Søg på tværs af foreningerne, og find det, du mangler.
        </p>
      </header>

      <form class="max-w-[900px]" @submit.prevent="submitSearch">
        <div class="mb-4">
          <label for="prop-search" class="mb-2 block text-2xl font-bold">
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
                maxlength="100"
                aria-describedby="prop-search-limit"
                placeholder="Søg fx efter en stol, kuffert eller lampe"
              />
            </div>
            <button
              class="action-button h-14 shrink-0 rounded-md bg-brand font-bold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-70"
              type="submit"
              :disabled="isSearching"
              :aria-busy="isSearching"
            >
              {{ isSearching ? 'Søger…' : 'Søg' }}
            </button>
          </div>
          <p id="prop-search-limit" class="mt-2 text-sm text-gray-medium">Søgeordet må højst være 100 tegn.</p>
        </div>

        <div class="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
          <div class="grid min-w-0 content-start gap-2 text-base font-bold">
            <label for="association-filter">Forening</label>
            <StyledDropdown
              id="association-filter"
              label="Forening"
              v-model="associationId"
              :options="associationOptions"
              :disabled="isLoadingAssociations || !!associationsError"
              :busy="isLoadingAssociations"
              size="medium"
            />
          </div>
          <div class="grid min-w-0 content-start gap-2 text-base font-bold">
            <label for="from-date">Fra dato <span class="font-normal text-gray-medium">(valgfrit)</span></label>
            <StyledDatePicker
              :key="`from-${datePickerResetKey}`"
              id="from-date"
              v-model="fromDate"
              label="Fra dato"
              size="medium"
              @update:editing="fromDateEditing = $event"
            />
          </div>
          <div class="grid min-w-0 content-start gap-2 text-base font-bold">
            <label for="to-date">Til dato <span class="font-normal text-gray-medium">(valgfrit)</span></label>
            <StyledDatePicker
              :key="`to-${datePickerResetKey}`"
              id="to-date"
              v-model="toDate"
              label="Til dato"
              size="medium"
              @update:editing="toDateEditing = $event"
            />
          </div>
        </div>
        <p v-if="searchValidationError" class="mt-3 text-sm text-brand" role="alert">
          {{ searchValidationError }}
        </p>
        <p
          v-else-if="(searchQuery || associationId) && dateValidationError"
          class="mt-3 text-sm text-brand"
          role="status"
        >
          Søgningen afventer. {{ dateValidationError }}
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
          <p>Søgningen opdateres automatisk. Vælg begge datoer for kun at se rekvisitter, der er ledige i perioden.</p>
          <button
            class="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            type="button"
            @click="resetSearch"
          >
            Nulstil
          </button>
        </div>
      </form>

      <section class="mt-10 border-t border-[#e2e0e0] pt-8 sm:mt-12 sm:pt-10" aria-labelledby="results-heading">
        <h2 id="results-heading" :class="hasSearched ? 'sr-only' : 'mb-3 text-2xl font-bold'">{{ hasSearched ? 'Søgeresultater' : 'Udforsk rekvisitter' }}</h2>
        <p v-if="isSearching || isSearchScheduled" class="py-8 text-center text-base text-gray-medium" role="status">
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
            class="grid auto-rows-fr grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4"
            aria-label="Søgeresultater"
          >
            <li
              v-for="prop in results"
              :key="prop.id"
            >
              <PropCard
                clickable
                :prop-id="prop.id"
                :name="prop.name"
                :description="prop.description"
                :image-id="prop.imageIds[0]"
                image-source="search"
                :association-name="prop.association.name"
                @select="openProp(prop.id)"
              />
            </li>
          </ul>
        </div>
        <template v-else>
          <p class="mb-5 text-base text-gray-medium">De nyeste rekvisitter på tværs af foreningerne. Kontrollér ledighed for den ønskede periode.</p>
          <p v-if="isLoadingRecent" class="py-8 text-center text-base text-gray-medium" role="status">Henter rekvisitter…</p>
          <div v-else-if="recentError" class="py-8 text-center text-base text-brand" role="alert">
            <p>{{ recentError }}</p>
            <button type="button" class="mt-3 underline" @click="loadRecent">Prøv igen</button>
          </div>
          <p v-else-if="recentResults.length === 0" class="py-8 text-center text-base text-gray-medium">Der er ingen rekvisitter at vise endnu.</p>
          <ul v-else class="grid auto-rows-fr grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-label="Udforsk rekvisitter">
            <li v-for="prop in recentResults" :key="prop.id">
              <PropCard clickable :prop-id="prop.id" :name="prop.name" :description="prop.description"
                :image-id="prop.imageIds[0]" image-source="search" :association-name="prop.association.name"
                @select="openProp(prop.id)" />
            </li>
          </ul>
        </template>
      </section>
    </main>
  </div>
</template>
