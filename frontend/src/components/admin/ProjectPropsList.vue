<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { UnauthorizedError } from '../../services/auth.service'
import { getProjectProps, type ProjectProp } from '../../services/project-prop.service'
import PropCard from '../PropCard.vue'

const props = defineProps<{ projectId: string, status: 'Aktivt' | 'Afsluttet', associationName?: string }>()
const router = useRouter()
const list = ref<ProjectProp[]>([])
const isLoading = ref(true)
const error = ref('')

async function handleError(value: unknown, fallback: string): Promise<string> {
  if (value instanceof UnauthorizedError) {
    await router.replace({ name: 'login' })
    return ''
  }
  return value instanceof Error ? value.message : fallback
}

async function loadList(): Promise<void> {
  isLoading.value = true
  error.value = ''
  try {
    list.value = await getProjectProps(props.projectId)
  } catch (value) {
    error.value = await handleError(value, 'Rekvisitlisten kunne ikke hentes.')
  } finally {
    isLoading.value = false
  }
}

onMounted(loadList)
</script>

<template>
  <section class="mt-8 border-t border-[#e2e0e0] py-6" aria-labelledby="project-list-heading">
    <h3 id="project-list-heading" class="text-xl font-bold">Rekvisitliste</h3>
    <p v-if="status === 'Aktivt'" class="mt-3 text-gray-medium">Gå til Egne rekvisitter, åbn en rekvisit, og vælg dette projekt for at tilføje den til listen.</p>
    <p v-else class="mt-3 text-gray-medium">Der kan ikke tilføjes rekvisitter herfra til afsluttede projekter.</p>
    <p class="mt-3 text-gray-medium">Listen er til planlægning og reserverer ikke rekvisitter.</p>
    <p v-if="isLoading" class="mt-4 text-gray-medium" role="status">Henter rekvisitliste…</p>
    <div v-else-if="error" class="mt-4 text-brand" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="mt-2 underline" @click="loadList">Prøv igen</button>
    </div>
    <p v-else-if="!list.length" class="mt-4 text-gray-medium">Der er endnu ingen rekvisitter på projektlisten.</p>
    <ul v-else class="mt-6 grid auto-rows-fr grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-label="Projektets rekvisitter">
      <li v-for="prop in list" :key="prop.propId" class="min-w-0">
        <PropCard
          :prop-id="prop.propId"
          :name="prop.name"
          :description="prop.deleted ? 'Slettet rekvisit' : prop.description"
          :image-id="prop.deleted ? undefined : prop.imageId"
          :association-name="associationName"
          :clickable="!prop.deleted"
          @select="router.push({ name: 'admin-prop-detail', params: { propId: prop.propId } })"
        />
      </li>
    </ul>
  </section>
</template>
