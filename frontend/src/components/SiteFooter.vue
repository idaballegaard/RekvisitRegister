<template>
  <footer
    id="support"
    class="flex min-h-[169px] items-start justify-between gap-8 bg-brand px-[7%] py-[56px] text-white max-[540px]:flex-col max-[540px]:gap-[30px] max-[540px]:px-8 max-[540px]:pt-11 max-[540px]:pb-12"
  >
    <div>
      <h2 class="text-3xl leading-[1.3] font-bold">Rekvisit Register</h2>
      <p class="mt-3 text-lg leading-[1.4]">Et fælles overblik. Mere plads til teater.</p>
      <p class="mt-8 text-lg">Esbjerg Amatørteater Råd</p>
    </div>
    <div class="min-w-[215px] max-[540px]:min-w-0">
      <h2 class="text-xl leading-[1.3] font-bold">Har du brug for hjælp?</h2>
      <p class="mt-3 text-lg leading-[1.4]">Kontakt din foreningsansvarlige.</p>
      <button
        class="mt-4 inline-flex cursor-not-allowed items-center gap-3 border-0 border-b border-white bg-transparent px-0 pt-0 pb-1 text-left text-lg text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-white"
        type="button"
        disabled
        title="Foreningsoversigten er ikke tilgængelig endnu"
      >
        Find din forening
        <svg
          class="size-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  </footer>
</template>
