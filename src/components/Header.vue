<script setup>
import { computed, onMounted } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const route = useRoute()
const router = useRouter()
const evalStore = useEvalStore()
const { isAdminMode, isLoading } = storeToRefs(evalStore)

onMounted(async () => {
	await evalStore.fetchAll()
})

const navItems = computed(() => [
	{
		name: 'evaluate',
		to: '/',
		label: 'Оценивание',
		isActive: route.path === '/' || route.path.startsWith('/evaluate'),
	},
	{
		name: 'results',
		to: '/results',
		label: 'Итоги',
		isActive: route.path.startsWith('/results'),
	},
	{
		name: 'admin',
		to: '/admin',
		label: 'Админка',
		isActive: route.path.startsWith('/admin'),
	},
])

const handleLogoutAdmin = async () => {
	evalStore.logoutAdmin()
	if (route.path.startsWith('/admin')) {
		await router.push('/admin')
	}
}
</script>

<template>
	<header class="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800/90 shadow-lg shadow-black/30">
		<div class="max-w-6xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
			<!-- Логотип / название приложения -->
			<RouterLink to="/" class="flex items-center gap-3.5 group min-w-0">
				<div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0 group-hover:scale-[1.03] transition-transform">
					<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
						<path d="M9 11l3 3L22 4" />
						<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
					</svg>
				</div>

				<div class="min-w-0">
					<div class="flex items-center gap-2">
						<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-400/30">
							<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
								<path d="M12 2l2.4 7.4h7.8l-6.3 4.6 2.4 7.4L12 16.8l-6.3 4.6 2.4-7.4L1.8 9.4h7.8L12 2z" />
							</svg>
							Критериальное оценивание
						</span>
					</div>
					<div class="mt-0.5 text-lg sm:text-xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent truncate">CriteriaScore</div>
				</div>
			</RouterLink>

			<!-- Навигация по основным разделам -->
			<nav class="flex items-center gap-1 bg-slate-800/90 p-1 rounded-2xl border border-slate-700/80">
				<RouterLink v-for="item in navItems" :key="item.name" :to="item.to" :class="['px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition inline-flex items-center gap-1.5', item.isActive ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white hover:bg-slate-800/80']">
					<!-- Оценивание -->
					<svg v-if="item.name === 'evaluate'" class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M9 11l3 3L22 4" />
						<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
					</svg>

					<!-- Итоги -->
					<svg v-else-if="item.name === 'results'" class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<line x1="18" y1="20" x2="18" y2="10" />
						<line x1="12" y1="20" x2="12" y2="4" />
						<line x1="6" y1="20" x2="6" y2="14" />
					</svg>

					<!-- Админка -->
					<svg v-else class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
					</svg>

					<span>{{ item.label }}</span>
				</RouterLink>
			</nav>

			<!-- Статус режима администратора -->
			<div class="flex items-center gap-2 shrink-0">
				<span v-if="isLoading" class="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-bold text-slate-400"> Синхронизация... </span>

				<template v-else-if="isAdminMode">
					<span class="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-xs font-extrabold text-emerald-300">
						<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
						Режим админа
					</span>
					<button type="button" @click="handleLogoutAdmin" class="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-300 transition cursor-pointer">Выйти</button>
				</template>

				<RouterLink v-else to="/admin" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-300 hover:text-amber-300 transition">
					<span class="w-2 h-2 rounded-full bg-slate-500" />
					Студент
				</RouterLink>
			</div>
		</div>
	</header>
</template>
