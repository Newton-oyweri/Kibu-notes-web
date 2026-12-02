<script setup lang="ts">
interface Programme {
  id: string
  title: string
  code: string
}

interface Unit {
  id: string
  title: string
  code: string
  description: string | null
}

interface UnitWithMeta extends Unit {
  academic_year: number | null
  semester: number | null
}

const route = useRoute()
const config = useRuntimeConfig()
const { $supabase } = useNuxtApp()

const slug = computed(() => String(route.params.slug))
const searchQuery = ref('')

const {
  data: programmeData,
  error,
  status,
  refresh
} = await useAsyncData(
  () => `programme-units-${slug.value}`,
  async () => {
    // 1. Programme
    const { data: programme, error: programmeError } = await $supabase
      .from('programmes')
      .select('id, title, code')
      .eq('code', slug.value)
      .single()

    if (programmeError) {
      if (programmeError.code === 'PGRST116') {
        throw createError({
          statusCode: 404,
          statusMessage: 'Programme not found'
        })
      }
      throw programmeError
    }

    // 2. Programme-unit relationships
    const { data: links, error: linksError } = await $supabase
      .from('programme_units')
      .select('unit_id, academic_year, semester')
      .eq('programme_id', programme.id)

    if (linksError) throw linksError

    const relationships = links ?? []
    const unitIds = relationships.map(l => l.unit_id)

    if (!unitIds.length) {
      return { programme: programme as Programme, units: [] as UnitWithMeta[] }
    }

    // 3. Units
    const { data: units, error: unitsError } = await $supabase
      .from('units')
      .select('id, title, code, description')
      .in('id', unitIds)
      .order('code')

    if (unitsError) throw unitsError

    const result: UnitWithMeta[] = ((units ?? []) as Unit[]).map(unit => {
      const rel = relationships.find(l => l.unit_id === unit.id)
      return {
        ...unit,
        academic_year: rel?.academic_year ?? null,
        semester: rel?.semester ?? null
      }
    })

    return { programme: programme as Programme, units: result }
  }
)

// Real 404 status for missing programmes (important for SEO: no soft 404s)
if ((error.value as any)?.statusCode === 404) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Programme not found',
    fatal: true
  })
}

const programme = computed(() => programmeData.value?.programme)
const units = computed(() => programmeData.value?.units ?? [])

// Search by unit code or title
const filteredUnits = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return units.value
  return units.value.filter(u =>
    `${u.code} ${u.title}`.toLowerCase().includes(q)
  )
})

// Group by year + semester; units with no year/semester go last
const groups = computed(() => {
  const map = new Map<string, {
    key: string
    label: string
    order: number
    units: UnitWithMeta[]
  }>()

  for (const unit of filteredUnits.value) {
    const hasInfo = unit.academic_year !== null
    const key = hasInfo ? `${unit.academic_year}-${unit.semester ?? 0}` : 'other'
    const label = hasInfo
      ? `Year ${unit.academic_year}${unit.semester ? ` · Semester ${unit.semester}` : ''}`
      : 'Other units'
    const order = hasInfo
      ? (unit.academic_year ?? 0) * 10 + (unit.semester ?? 0)
      : Number.MAX_SAFE_INTEGER

    const existing = map.get(key)
    if (existing) existing.units.push(unit)
    else map.set(key, { key, label, order, units: [unit] })
  }

  return [...map.values()].sort((a, b) => a.order - b.order)
})

/* ---------- Collapsible groups (all folded by default) ---------- */
const openGroups = ref<Set<string>>(new Set())
const isSearching = computed(() => !!searchQuery.value.trim())

// While searching, every matching group opens so results are visible
const isOpen = (key: string) => isSearching.value || openGroups.value.has(key)

const onToggle = (key: string, event: Event) => {
  if (isSearching.value) return
  const open = (event.target as HTMLDetailsElement).open
  const next = new Set(openGroups.value)
  if (open) next.add(key)
  else next.delete(key)
  openGroups.value = next
}

const allOpen = computed(() =>
  groups.value.length > 0 &&
  groups.value.every(g => openGroups.value.has(g.key))
)

const toggleAll = () => {
  openGroups.value = allOpen.value
    ? new Set()
    : new Set(groups.value.map(g => g.key))
}

/* ---------- SEO ---------- */
const siteUrl = computed(() =>
  String((config.public as any).siteUrl || useRequestURL().origin).replace(/\/$/, '')
)
const pageUrl = computed(() => `${siteUrl.value}/programmes/${slug.value}`)

const seoTitle = computed(() =>
  programme.value
    ? `${programme.value.title} (${programme.value.code}) Units, Notes & Past Papers | Kibu Notes`
    : 'Programme | Kibu Notes'
)

const seoDescription = computed(() =>
  programme.value
    ? `Browse all ${programme.value.title} (${programme.value.code}) units at Kibabii University by year and semester. Free study notes and past papers for every unit.`
    : 'Explore study notes and past papers at Kibabii University.'
)

useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  ogType: 'website',
  ogUrl: pageUrl,
  ogSiteName: 'Kibu Notes',
  ogLocale: 'en_KE',
  twitterCard: 'summary',
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
  robots: 'index, follow'
})

const jsonLd = computed(() => {
  if (!programme.value) return null

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl.value}/` },
          { '@type': 'ListItem', position: 2, name: 'Programmes', item: `${siteUrl.value}/programmes` },
          { '@type': 'ListItem', position: 3, name: programme.value.title, item: pageUrl.value }
        ]
      },
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl.value}#page`,
        url: pageUrl.value,
        name: seoTitle.value,
        description: seoDescription.value,
        inLanguage: 'en-KE',
        isPartOf: { '@type': 'WebSite', name: 'Kibu Notes', url: siteUrl.value },
        about: {
          '@type': 'EducationalOccupationalProgram',
          name: programme.value.title,
          identifier: programme.value.code,
          provider: { '@type': 'CollegeOrUniversity', name: 'Kibabii University' }
        },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: units.value.map((unit, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'Course',
              name: unit.title,
              courseCode: unit.code,
              url: `${siteUrl.value}/units/${unit.code}`,
              provider: { '@type': 'CollegeOrUniversity', name: 'Kibabii University' }
            }
          }))
        }
      }
    ]
  }
})

useHead({
  link: [{ rel: 'canonical', href: pageUrl }],
  script: computed(() =>
    jsonLd.value
      ? [{
          type: 'application/ld+json',
          innerHTML: JSON.stringify(jsonLd.value).replace(/</g, '\\u003c')
        }]
      : []
  )
})
</script>

<template>
  <UContainer class="py-8 md:py-12 space-y-8">

    <!-- Breadcrumbs -->
    <nav v-if="programme" aria-label="Breadcrumb" class="text-sm text-muted">
      <ol class="flex flex-wrap items-center gap-1.5">
        <li>
          <NuxtLink to="/" class="hover:text-primary">Home</NuxtLink>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <NuxtLink to="/programmes" class="hover:text-primary">Programmes</NuxtLink>
        </li>
        <li aria-hidden="true">/</li>
        <li class="text-default" aria-current="page">{{ programme.code }}</li>
      </ol>
    </nav>

    <!-- Header -->
    <header v-if="programme" class="space-y-3">
      <UBadge color="primary" variant="subtle">
        {{ programme.code }}
      </UBadge>

      <h1 class="text-3xl md:text-4xl font-bold tracking-tight">
        {{ programme.title }}
      </h1>

      <p class="text-muted max-w-2xl leading-7">
        Browse units, study notes and past papers for {{ programme.title }}
        at Kibabii University, organised by year and semester.
      </p>
    </header>

    <!-- Loading -->
    <div
      v-if="status === 'pending'"
      class="flex flex-col items-center justify-center py-20 gap-3"
    >
      <UIcon
        name="i-lucide-loader-circle"
        class="size-8 animate-spin text-primary"
      />
      <p class="text-sm text-muted">Loading units...</p>
    </div>

    <!-- Error -->
    <UAlert
      v-else-if="error"
      color="error"
      variant="subtle"
      title="Unable to load programme"
      :description="error.message"
    >
      <template #actions>
        <UButton color="error" variant="outline" size="sm" @click="refresh()">
          Try again
        </UButton>
      </template>
    </UAlert>

    <main v-else-if="programme" class="space-y-6">

      <!-- Search + expand/collapse -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <UInput
          v-model="searchQuery"
          icon="i-lucide-search"
          placeholder="Search unit code or unit name..."
          size="lg"
          class="flex-1"
          aria-label="Search units"
        />

        <UButton
          v-if="groups.length > 1 && !isSearching"
          color="neutral"
          variant="outline"
          size="lg"
          :icon="allOpen ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
          @click="toggleAll"
        >
          {{ allOpen ? 'Collapse all' : 'Expand all' }}
        </UButton>
      </div>

      <!-- Year / semester dropdowns (folded by default) -->
      <section v-if="groups.length" class="space-y-3">
        <details
          v-for="group in groups"
          :key="group.key"
          :open="isOpen(group.key)"
          class="group rounded-lg border border-default bg-default"
          @toggle="onToggle(group.key, $event)"
        >
          <summary
            class="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 select-none [&::-webkit-details-marker]:hidden"
          >
            <h2 class="text-lg font-semibold">{{ group.label }}</h2>

            <UIcon
              name="i-lucide-chevron-down"
              class="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
            />
          </summary>

          <div class="grid gap-3 border-t border-default p-4 sm:grid-cols-2 lg:grid-cols-3">
            <UCard
              v-for="unit in group.units"
              :key="unit.id"
              class="hover:border-primary/50 transition-colors"
              :ui="{ body: 'p-4 sm:p-4' }"
            >
              <div class="flex h-full flex-col gap-3">
                <div class="flex-1 space-y-1">
                  <p class="text-sm font-medium text-primary">
                    {{ unit.code }}
                  </p>

                  <h3 class="font-semibold leading-snug">
                    <NuxtLink
                      :to="`/units/${unit.code}`"
                      class="hover:text-primary"
                    >
                      {{ unit.title }}
                    </NuxtLink>
                  </h3>
                </div>

                <UButton
                  block
                  color="primary"
                  variant="soft"
                  :to="`/units/${unit.code}`"
                  trailing-icon="i-lucide-arrow-right"
                  :aria-label="`View notes and past papers for ${unit.code} ${unit.title}`"
                >
                  Notes &amp; past papers
                </UButton>
              </div>
            </UCard>
          </div>
        </details>
      </section>

      <!-- Empty state -->
      <UCard v-else class="text-center py-12">
        <UIcon
          name="i-lucide-search-x"
          class="size-10 text-muted mx-auto mb-3"
        />
        <h2 class="font-semibold">No units found</h2>
        <p class="text-sm text-muted mt-1">
          {{ isSearching ? 'Try a different unit code or name.' : 'Units for this programme have not been added yet.' }}
        </p>
        <UButton
          v-if="isSearching"
          variant="link"
          color="primary"
          @click="searchQuery = ''"
        >
          Clear search
        </UButton>
      </UCard>

    </main>

  </UContainer>
</template>