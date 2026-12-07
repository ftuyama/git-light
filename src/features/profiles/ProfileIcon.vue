<script setup lang="ts">
import { DEFAULT_PROFILE_ICON, type ProfileIconId } from '@/lib/profiles'
import { PROFILE_ICONS } from './icons'

withDefaults(defineProps<{ icon: ProfileIconId; size?: number }>(), { size: 16 })
</script>

<template>
  <component
    :is="PROFILE_ICONS[icon] ?? PROFILE_ICONS[DEFAULT_PROFILE_ICON]"
    :size="size"
    aria-hidden="true"
  />
</template>
