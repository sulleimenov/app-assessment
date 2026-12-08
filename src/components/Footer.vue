<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
	startYear: {
		type: Number,
		default: 2026,
	},
})

const currentYear = new Date().getFullYear()

const yearLabel = computed(() => {
	const start = Number(props.startYear) || currentYear
	return currentYear > start ? `${start}–${currentYear}` : `${currentYear}`
})
</script>

<template>
	<footer class="border-t border-slate-800/90 bg-slate-950/90 mt-12">
		<div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
			<div class="text-center sm:text-left space-y-0.5">
				<p class="font-semibold text-slate-200">Разработчик: <span class="font-extrabold text-amber-300">Сулейменов Асылхан Аузханович</span></p>
				<p class="text-slate-500">Система критериального оценивания, самооценки и взаимооценки · {{ yearLabel }}</p>
			</div>

			<nav class="flex flex-wrap items-center justify-center gap-4 font-bold">
				<RouterLink to="/" class="text-slate-300 hover:text-amber-300 transition"> Оценивание </RouterLink>
				<RouterLink to="/results" class="text-slate-300 hover:text-amber-300 transition"> Итоги </RouterLink>
				<RouterLink to="/admin" class="text-slate-300 hover:text-amber-300 transition"> Админка </RouterLink>
			</nav>
		</div>
	</footer>
</template>
