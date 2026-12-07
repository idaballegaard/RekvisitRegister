<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { formatProjectDate } from '../../composables/admin/projectDate'
import { UnauthorizedError } from '../../services/auth.service'
import { reserveProjectProp, type ProjectReservation } from '../../services/project-prop.service'

const props = defineProps<{ projectId: string, propId: string, startDate: string, endDate: string, reservation?: ProjectReservation }>()
const emit = defineEmits<{ refresh: [] }>()
const router = useRouter()
const saving = ref(false)
const error = ref('')
const mustRefresh = ref(false)

async function reserve(): Promise<void> {
  if (saving.value || mustRefresh.value || props.reservation) return
  saving.value = true
  error.value = ''
  try {
    await reserveProjectProp(props.projectId, props.propId)
    mustRefresh.value = true
    emit('refresh')
  } catch (value) {
    if (value instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    error.value = value instanceof Error ? value.message : 'Reservationen kunne ikke oprettes.'
    mustRefresh.value = true
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="grid gap-2 text-sm">
    <p v-if="reservation" class="rounded bg-green-50 px-3 py-2 font-semibold text-green-800" role="status">Reserveret til projektet: {{ formatProjectDate(reservation.startDate) }} – {{ formatProjectDate(reservation.endDate) }}</p>
    <template v-else>
      <p class="rounded bg-amber-50 px-3 py-2 font-semibold text-amber-900">Gemt til planlægning</p>
      <p class="text-gray-medium">Projektperiode: {{ formatProjectDate(startDate) }} – {{ formatProjectDate(endDate) }}</p>
      <button type="button" :disabled="saving || mustRefresh" class="justify-self-start rounded bg-brand px-3 py-2 font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50" @click="reserve">
        {{ saving ? 'Reserverer…' : 'Reservér til projektet' }}
      </button>
    </template>
    <p v-if="error" class="text-brand" role="alert">{{ error }}</p>
    <button v-if="mustRefresh && error" type="button" class="justify-self-start text-brand underline" @click="emit('refresh')">Opdatér projektlisten</button>
  </div>
</template>
