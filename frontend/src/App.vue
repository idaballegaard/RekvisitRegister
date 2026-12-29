<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import SiteNavbar from './components/SiteNavbar.vue'
import SiteFooter from './components/SiteFooter.vue'

const route = useRoute()
</script>

<template>
  <div class="flex min-h-screen min-h-[100svh] flex-col bg-white font-sans text-gray-dark">
    <SiteNavbar v-if="route.meta.requiresAuth || route.name === 'home'" />
    <div class="flex flex-1 flex-col">
      <RouterView v-slot="{ Component, route: renderedRoute }">
        <KeepAlive
          v-if="renderedRoute.name === 'home' || renderedRoute.name === 'search-prop-detail'"
          include="HomeView"
        >
          <component
            v-if="renderedRoute.name === 'home'"
            :is="Component"
            class="flex-1"
          />
        </KeepAlive>
        <component
          v-if="renderedRoute.name !== 'home'"
          :is="Component"
          class="flex-1"
        />
      </RouterView>
    </div>
    <SiteFooter />
  </div>
</template>