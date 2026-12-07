import type { Component } from 'vue'
import {
  BookOpen,
  Briefcase,
  Bug,
  Camera,
  Code2,
  FlaskConical,
  FolderGit2,
  Gamepad2,
  Globe,
  GraduationCap,
  Heart,
  Laptop,
  Music,
  Rocket,
  Star,
  User,
} from '@lucide/vue'
import type { ProfileIconId } from '@/lib/profiles'

/** Profile icon ids mapped to their Lucide component. */
export const PROFILE_ICONS: Record<ProfileIconId, Component> = {
  user: User,
  briefcase: Briefcase,
  laptop: Laptop,
  'folder-git': FolderGit2,
  rocket: Rocket,
  star: Star,
  code: Code2,
  flask: FlaskConical,
  bug: Bug,
  globe: Globe,
  heart: Heart,
  'graduation-cap': GraduationCap,
  music: Music,
  gamepad: Gamepad2,
  camera: Camera,
  book: BookOpen,
}
