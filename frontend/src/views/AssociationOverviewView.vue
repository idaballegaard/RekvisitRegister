<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getAssociationOverview, type AssociationOverviewEntry } from '../services/association.service'
import { UnauthorizedError } from '../services/auth.service'

const router = useRouter()
const associations = ref<AssociationOverviewEntry[]>([])
const currentAssociationId = ref('')
const isLoading = ref(true)
const errorMessage = ref('')

async function load(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const overview = await getAssociationOverview()
    associations.value = overview.associations
    currentAssociationId.value = overview.currentAssociationId
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: '/associations' } })
      return
    }
    errorMessage.value = error instanceof Error ? error.message : 'Foreningerne kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
}

onMounted(load)
</script>

<template>
  <main class="mx-auto w-full max-w-[1440px] px-5 pt-14 pb-16 font-sans sm:px-8 max-[700px]:pt-9">
    <header>
      <h1 class="text-3xl leading-tight font-bold max-[540px]:text-2xl">Teaterforeninger</h1>
      <p class="mt-4 text-lg text-gray-medium">Find kontaktoplysninger på foreningerne, og tag kontakt, hvis du har spørgsmål om deres rekvisitter.</p>
    </header>

    <p v-if="isLoading" class="mt-12 text-gray-medium" role="status">Henter foreninger…</p>
    <div v-else-if="errorMessage" class="mt-12" role="alert">
      <p class="text-brand">{{ errorMessage }}</p>
      <button type="button" class="mt-3 text-brand underline" @click="load">Prøv igen</button>
    </div>
    <section v-else class="mt-12" aria-labelledby="association-list-heading">
      <div class="flex items-baseline justify-between gap-4 border-b border-[#e2e0e0] pb-4">
        <h2 id="association-list-heading" class="text-lg font-bold">Foreninger på platformen</h2>
        <span class="text-sm text-gray-medium">{{ associations.length }} {{ associations.length === 1 ? 'forening' : 'foreninger' }}</span>
      </div>
      <p v-if="!associations.length" class="py-8 text-gray-medium">Der er endnu ingen foreninger på platformen.</p>
      <article v-for="association in associations" :key="association.id" class="border-b border-[#e2e0e0] py-8">
        <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h3 class="text-xl font-bold text-brand">{{ association.name ?? 'Foreningens navn er ikke tilgængeligt' }}</h3>
          <span v-if="association.id.toLowerCase() === currentAssociationId.toLowerCase()" class="text-sm text-gray-medium">Din forening</span>
        </div>
        <dl class="mt-6 grid grid-cols-3 gap-5 max-[600px]:grid-cols-1">
          <div>
            <dt class="text-sm text-gray-medium">Kontaktperson</dt>
            <dd class="mt-1">{{ association.contactPerson?.name || (association.hasUnavailableContactInformation ? 'Ikke tilgængelig' : 'Ikke oplyst') }}</dd>
          </div>
          <div class="min-w-0">
            <dt class="text-sm text-gray-medium">E-mail</dt>
            <dd class="mt-1 break-words">
              <a v-if="association.contactPerson?.email" class="text-brand underline" :href="`mailto:${association.contactPerson.email}`">{{ association.contactPerson.email }}</a>
              <span v-else class="text-gray-medium">{{ association.hasUnavailableContactInformation ? 'Ikke tilgængelig' : 'Ikke oplyst' }}</span>
            </dd>
          </div>
          <div>
            <dt class="text-sm text-gray-medium">Telefon</dt>
            <dd class="mt-1">
              <a v-if="association.contactPerson?.phone" class="text-brand underline" :href="`tel:${association.contactPerson.phone}`">{{ association.contactPerson.phone }}</a>
              <span v-else class="text-gray-medium">{{ association.hasUnavailableContactInformation ? 'Ikke tilgængelig' : 'Ikke oplyst' }}</span>
            </dd>
          </div>
        </dl>
        <p v-if="association.hasUnavailableContactInformation" class="mt-3 text-sm text-brand">
          En eller flere kontaktoplysninger kunne ikke vises.
        </p>
        <details class="mt-6">
          <summary class="cursor-pointer text-brand focus-visible:outline-2 focus-visible:outline-brand">
            Lageradresser<span v-if="!association.hasUnavailableStorageLocations"> ({{ association.storageLocations.length }})</span>
          </summary>
          <p v-if="!association.storageLocations.length && !association.hasUnavailableStorageLocations" class="mt-3 text-gray-medium">Ingen lageradresser oplyst.</p>
          <ul v-if="association.storageLocations.length" class="mt-3 grid grid-cols-3 gap-4 pl-5 text-gray-medium max-[600px]:grid-cols-1">
            <li v-for="location in association.storageLocations" :key="location.id">
              {{ location.address }}<br>{{ location.postalCode }} {{ location.city }}
            </li>
          </ul>
        </details>
        <p v-if="association.hasUnavailableStorageLocations" class="mt-3 text-sm text-brand">
          En eller flere lageradresser kunne ikke vises.
        </p>
      </article>
    </section>
  </main>
</template>
