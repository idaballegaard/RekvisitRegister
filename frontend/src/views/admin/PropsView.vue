<script setup lang="ts">
import PropCard from '../../components/PropCard.vue'
import type { CurrentUserProfile } from '../../services/auth.service'
import type { useAssociationProps } from '../../composables/admin/useAssociationProps'

const { state, profile } = defineProps<{
  state: ReturnType<typeof useAssociationProps>
  profile: CurrentUserProfile
}>()
const { props, propSearch, isLoadingProps, propsErrorMessage, filteredProps, openProp, createProp } = state
</script>

<template>
  <section
    class="py-10"
    aria-labelledby="props-heading"
  >
    <div class="mb-7 flex flex-wrap items-start justify-between gap-5">
      <div>
        <h2 id="props-heading" class="text-xl font-bold text-brand">
          Egne rekvisitter
        </h2>
        <p class="mt-2 text-base text-gray-medium">
          Find foreningens rekvisitter.
        </p>
      </div>
      <button
        v-if="profile.role === 'associationAdmin' || profile.role === 'propManager'"
        type="button"
        class="action-button rounded-[4px] bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        @click="createProp"
      >
        Tilføj rekvisit
      </button>
    </div>
    <div class="mb-6 flex flex-wrap items-center justify-between gap-5">
      <label class="grid w-full max-w-[32rem] gap-2 text-base text-gray-medium" for="prop-search">
        <span class="sr-only">Søg i egne rekvisitter</span>
        <input
          id="prop-search"
          v-model="propSearch"
          aria-label="Søg i egne rekvisitter"
          class="h-12 w-full rounded border border-gray-light px-4 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
          type="search"
          autocomplete="off"
          placeholder="Søg i egne rekvisitter"
        />
      </label>
      <p v-if="props !== null" class="text-base text-gray-medium" aria-live="polite">
        {{ filteredProps.length }} af {{ props.length }} rekvisitter
      </p>
    </div>
    <p v-if="isLoadingProps" class="py-8 text-base text-gray-medium" role="status">
      Henter rekvisitter…
    </p>
    <p v-else-if="propsErrorMessage" class="py-4 text-base text-brand" role="alert">
      {{ propsErrorMessage }}
    </p>
    <p v-else-if="props?.length === 0" class="py-8 text-base text-gray-medium">
      Foreningen har endnu ikke registreret nogen rekvisitter.
    </p>
    <p v-else-if="filteredProps.length === 0" class="py-8 text-base text-gray-medium">
      Ingen rekvisitter matcher søgningen.
    </p>
    <ul
      v-else
      class="grid auto-rows-fr grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4"
      aria-label="Foreningens rekvisitter"
    >
      <li
        v-for="prop in filteredProps"
        :key="prop.id"
      >
        <PropCard
          clickable
          :prop-id="prop.id"
          :name="prop.name"
          :description="prop.description"
          :image-id="prop.imageIds?.[0]"
          :association-name="profile.associationName ?? undefined"
          :image-placeholder-label="`Billedområde for ${prop.name}`"
          @select="openProp(prop.id)"
        />
      </li>
    </ul>
  </section>
</template>
