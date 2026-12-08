<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const evalStore = useEvalStore()
const { isLoading, fatalError, config, evaluations, isAdminMode } = storeToRefs(evalStore)

const viewMode = ref('journal') // 'journal' | 'summary'

const selectedGroupInput = ref('')
const groupPinInput = ref('')
const unlockedGroup = ref('') // только в памяти компонента, сбрасывается при перезаходе
const adminViewAllGroups = ref(false)
const pinError = ref('')
const actionError = ref('')
const isRefreshing = ref(false)
const deletingId = ref('')

const selectedEvaluation = ref(null)
const selectedSubjectFilter = ref('ALL')
const selectedTopicFilter = ref('ALL')
const selectedTypeFilter = ref('ALL')
const searchQuery = ref('')

watch(isAdminMode, (active) => {
	if (!active && adminViewAllGroups.value) {
		adminViewAllGroups.value = false
	}
})

const resolveEvaluationGroup = (ev) => {
	if (ev?.targetGroup) return String(ev.targetGroup)
	const byId = config.value.students.find((s) => String(s.id) === String(ev?.targetId))
	if (byId?.group) return String(byId.group)
	const byName = config.value.students.find((s) => s.name === ev?.targetName)
	return byName?.group ? String(byName.group) : ''
}

const getExpectedPinForGroup = (grp) => {
	const pins = config.value.groupPins || {}
	if (Object.prototype.hasOwnProperty.call(pins, grp) && String(pins[grp]).trim() !== '') {
		return String(pins[grp]).trim()
	}
	return '1234'
}

const unlockGroup = () => {
	pinError.value = ''
	if (!selectedGroupInput.value) {
		pinError.value = 'Выберите группу.'
		return
	}
	const expected = getExpectedPinForGroup(selectedGroupInput.value)
	if (groupPinInput.value.trim() === expected) {
		unlockedGroup.value = selectedGroupInput.value
		adminViewAllGroups.value = false
		groupPinInput.value = ''
	} else {
		pinError.value = 'Неверный пароль для выбранной группы.'
	}
}

const lockGroup = () => {
	unlockedGroup.value = ''
	adminViewAllGroups.value = false
	groupPinInput.value = ''
	pinError.value = ''
	actionError.value = ''
	selectedSubjectFilter.value = 'ALL'
	selectedTopicFilter.value = 'ALL'
	selectedTypeFilter.value = 'ALL'
	searchQuery.value = ''
}

const openAllGroupsAsAdmin = () => {
	if (!isAdminMode.value) return
	adminViewAllGroups.value = true
	unlockedGroup.value = ''
	groupPinInput.value = ''
	pinError.value = ''
}

const loadResults = async () => {
	actionError.value = ''
	isRefreshing.value = true
	try {
		await evalStore.fetchAll({ force: true })
		if (!selectedGroupInput.value && config.value.groups.length) {
			selectedGroupInput.value = config.value.groups[0]
		}
	} catch (err) {
		actionError.value = err?.message || 'Ошибка при обновлении данных'
	} finally {
		isRefreshing.value = false
	}
}

onMounted(async () => {
	await evalStore.fetchAll()
	if (!selectedGroupInput.value && config.value.groups.length) {
		selectedGroupInput.value = config.value.groups[0]
	}
})

const sortedEvaluations = computed(() =>
	[...evaluations.value].sort((a, b) => {
		const tA = a?.createdAt ? new Date(a.createdAt).getTime() : 0
		const tB = b?.createdAt ? new Date(b.createdAt).getTime() : 0
		return tB - tA
	}),
)

const availableTopicsForFilter = computed(() => {
	if (selectedSubjectFilter.value === 'ALL') return config.value.topics
	return config.value.topics.filter((t) => String(t.subjectId) === String(selectedSubjectFilter.value))
})

const filteredEvaluations = computed(() => {
	return sortedEvaluations.value.filter((ev) => {
		if (!adminViewAllGroups.value) {
			if (!unlockedGroup.value) return false
			if (resolveEvaluationGroup(ev) !== unlockedGroup.value) return false
		}
		if (selectedSubjectFilter.value !== 'ALL' && String(ev.subjectId) !== String(selectedSubjectFilter.value)) {
			return false
		}
		if (selectedTopicFilter.value !== 'ALL' && String(ev.topicId) !== String(selectedTopicFilter.value)) {
			return false
		}
		if (selectedTypeFilter.value !== 'ALL' && ev.type !== selectedTypeFilter.value) {
			return false
		}
		if (searchQuery.value) {
			const q = searchQuery.value.toLowerCase()
			const text = [ev.targetName, ev.evaluatorName, ev.subjectTitle, ev.topicTitle, resolveEvaluationGroup(ev)].filter(Boolean).join(' ').toLowerCase()
			if (!text.includes(q)) return false
		}
		return true
	})
})

watch(
	filteredEvaluations,
	(list) => {
		if (!list.length) {
			selectedEvaluation.value = null
			return
		}
		const stillExists = selectedEvaluation.value ? list.find((e) => String(e.id) === String(selectedEvaluation.value.id)) : null
		selectedEvaluation.value = stillExists || list[0]
	},
	{ immediate: true },
)

const handleDelete = async (ev) => {
	if (!isAdminMode.value || !ev?.id || deletingId.value) return
	const ok = window.confirm(
		`Удалить оценку для «${ev.targetName}» (проверил(а): ${ev.evaluatorName}, ${ev.totalScore}/${ev.maxScore} б.)?`,
	)
	if (!ok) return

	actionError.value = ''
	deletingId.value = String(ev.id)
	try {
		await evalStore.deleteEvaluation(ev.id)
	} catch (err) {
		actionError.value = err?.message || 'Не удалось удалить оценку'
	} finally {
		deletingId.value = ''
	}
}

const getDetailEarnedPoints = (item) => {
	if (Array.isArray(item?.selectedDescriptors) && item.selectedDescriptors.length) {
		return item.selectedDescriptors.reduce((sum, d) => sum + (Number(d.points) || 0), 0)
	}
	if (item?.points !== undefined) {
		return item.passed === false ? 0 : Number(item.points) || 0
	}
	return item?.passed ? 1 : 0
}

const getDetailMaxPoints = (item, ev) => {
	if (Number(item?.maxPoints) > 0) return Number(item.maxPoints)
	const topic = config.value.topics.find((t) => String(t.id) === String(ev?.topicId))
	const crit = Array.isArray(topic?.criteria)
		? topic.criteria.find((c) => String(c.id) === String(item?.criterionId) || c.title === item?.title)
		: null
	if (crit && Array.isArray(crit.descriptors) && crit.descriptors.length) {
		return crit.descriptors.reduce((sum, d) => sum + Math.max(1, Number(d.points) || 0), 0)
	}
	if (Number(crit?.points) > 0) return Number(crit.points)
	return Math.max(getDetailEarnedPoints(item), Number(item?.points) || 1)
}

const getDetailSelectedDescriptors = (item) => {
	if (Array.isArray(item?.selectedDescriptors)) {
		return item.selectedDescriptors
	}
	return []
}

const isDetailPassed = (item) => {
	if (Array.isArray(item?.selectedDescriptors)) {
		return item.selectedDescriptors.length > 0
	}
	return Boolean(item?.passed) || getDetailEarnedPoints(item) > 0
}

const passedCount = (ev) => {
	if (!Array.isArray(ev?.details)) return 0
	return ev.details.filter((d) => isDetailPassed(d)).length
}

const calcPercent = (score, max) => {
	const s = Number(score) || 0
	const m = Number(max) || 0
	if (!m) return 0
	return Math.round((s / m) * 100)
}

const averageScore = computed(() => {
	if (!filteredEvaluations.value.length) return '0.0'
	const sum = filteredEvaluations.value.reduce((acc, ev) => acc + (Number(ev.totalScore) || 0), 0)
	return (sum / filteredEvaluations.value.length).toFixed(1)
})

const averagePercent = computed(() => {
	if (!filteredEvaluations.value.length) return 0
	const sum = filteredEvaluations.value.reduce((acc, ev) => acc + calcPercent(ev.totalScore, ev.maxScore), 0)
	return Math.round(sum / filteredEvaluations.value.length)
})

const studentSummaries = computed(() => {
	const map = new Map()

	filteredEvaluations.value.forEach((ev) => {
		const key = String(ev.targetId || ev.targetName || 'unknown')
		if (!map.has(key)) {
			map.set(key, {
				key,
				name: ev.targetName || 'Неизвестно',
				group: resolveEvaluationGroup(ev),
				count: 0,
				totalScore: 0,
				maxScore: 0,
				selfPercents: [],
				peerPercents: [],
			})
		}
		const entry = map.get(key)
		entry.count += 1
		entry.totalScore += Number(ev.totalScore) || 0
		entry.maxScore += Number(ev.maxScore) || 0

		const pct = calcPercent(ev.totalScore, ev.maxScore)
		if (ev.type === 'self') {
			entry.selfPercents.push(pct)
		} else {
			entry.peerPercents.push(pct)
		}
	})

	return Array.from(map.values())
		.map((entry) => {
			const selfAvg = entry.selfPercents.length ? Math.round(entry.selfPercents.reduce((a, b) => a + b, 0) / entry.selfPercents.length) : null
			const peerAvg = entry.peerPercents.length ? Math.round(entry.peerPercents.reduce((a, b) => a + b, 0) / entry.peerPercents.length) : null

			return {
				...entry,
				selfAvg,
				peerAvg,
				overallPercent: calcPercent(entry.totalScore, entry.maxScore),
			}
		})
		.sort((a, b) => b.overallPercent - a.overallPercent)
})

const formatDate = (iso) => {
	if (!iso) return ''
	try {
		return new Date(iso).toLocaleString('ru-RU', {
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
		})
	} catch {
		return iso
	}
}
</script>

<template>
	<div class="max-w-6xl mx-auto px-4 sm:px-6 py-8">
		<!-- Загрузка / ошибка -->
		<div v-if="isLoading" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-14 flex flex-col items-center justify-center gap-3 text-slate-400">
			<svg class="w-9 h-9 text-amber-400 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
				<path d="M21 12a9 9 0 1 1-6.219-8.56" />
			</svg>
			<span class="text-sm font-medium">Загружаем группы, темы и оценки...</span>
		</div>

		<div v-else-if="fatalError" class="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-3xl p-6 text-center">
			<p class="font-bold">Ошибка загрузки данных</p>
			<p class="text-sm text-rose-300/80 mt-1">{{ fatalError }}</p>
		</div>

		<!-- ЭКРАН ВВОДА ПАРОЛЯ ГРУППЫ (БЕЗ СЕССИИ) -->
		<section v-else-if="!unlockedGroup && !adminViewAllGroups" class="max-w-md mx-auto">
			<div class="bg-slate-900/95 border border-slate-800 rounded-3xl p-7 sm:p-8 shadow-xl shadow-black/30">
				<div class="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-5">
					<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
						<path d="M7 11V7a5 5 0 0 1 10 0v4" />
					</svg>
				</div>

				<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-400/30 mb-2"> Доступ по паролю группы </span>

				<h1 class="text-2xl sm:text-3xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Итоги группы</h1>
				<p class="mt-1.5 text-sm text-slate-400">Выберите свою группу и введите пароль. Доступ действует только пока открыт просмотр — при перезаходе пароль запрашивается заново.</p>

				<form @submit.prevent="unlockGroup" class="mt-6 space-y-4">
					<div>
						<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> Группа </label>
						<select v-model="selectedGroupInput" @change="pinError = ''" required class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-bold text-white focus:outline-none transition">
							<option value="" disabled>-- Выберите группу --</option>
							<option v-for="grp in config.groups" :key="grp" :value="grp">
								{{ grp }}
							</option>
						</select>
					</div>

					<div>
						<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> Пароль группы </label>
						<input v-model="groupPinInput" @input="pinError = ''" type="password" required autocomplete="off" placeholder="Введите пароль группы..." class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white placeholder-slate-500 focus:outline-none transition" />
					</div>

					<div v-if="pinError" class="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center gap-2">
						<svg class="w-4 h-4 shrink-0 text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<circle cx="12" cy="12" r="10" />
							<line x1="12" y1="8" x2="12" y2="12" />
							<line x1="12" y1="16" x2="12.01" y2="16" />
						</svg>
						<span>{{ pinError }}</span>
					</div>

					<button type="submit" :disabled="!config.groups.length" class="w-full py-3.5 px-5 rounded-2xl font-black text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-45">Открыть результаты группы</button>
				</form>

				<div v-if="isAdminMode" class="mt-5 pt-4 border-t border-slate-800 text-center">
					<button type="button" @click="openAllGroupsAsAdmin" class="text-xs font-bold text-amber-400 hover:text-amber-300 transition cursor-pointer">Открыть все группы (режим администратора)</button>
				</div>
			</div>
		</section>

		<!-- ОСНОВНОЙ ДАШБОРД ИТОГОВ -->
		<div v-else>
			<!-- Шапка и фильтры -->
			<header class="mb-8">
				<div class="flex flex-wrap items-start justify-between gap-4 mb-8">
					<div>
						<div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-bold text-amber-300 mb-2">
							<svg class="w-3.5 h-3.5 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<line x1="18" y1="20" x2="18" y2="10" />
								<line x1="12" y1="20" x2="12" y2="4" />
								<line x1="6" y1="20" x2="6" y2="14" />
							</svg>
							<span>{{ adminViewAllGroups ? 'Все группы (администратор)' : `Группа: ${unlockedGroup}` }}</span>
						</div>

						<h1 class="text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Итоги оценивания</h1>
						<p class="mt-1 text-sm text-slate-400">
							{{ adminViewAllGroups ? 'Просмотр результатов по всем группам' : `Показаны результаты только группы ${unlockedGroup}` }}
						</p>
					</div>

					<button type="button" @click="lockGroup" class="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/50 text-xs font-bold text-slate-200 hover:text-amber-300 transition cursor-pointer inline-flex items-center gap-2 shrink-0">
						<svg class="w-4 h-4 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
							<path d="M7 11V7a5 5 0 0 1 10 0v4" />
						</svg>
						<span>Сменить группу</span>
					</button>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-5">
					<select v-model="selectedSubjectFilter" @change="selectedTopicFilter = 'ALL'" class="w-full min-w-0 truncate bg-slate-900 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-200 focus:outline-none transition">
						<option value="ALL">Все предметы</option>
						<option v-for="subj in config.subjects" :key="subj.id" :value="String(subj.id)">
							{{ subj.title }}
						</option>
					</select>

					<select v-model="selectedTopicFilter" class="w-full min-w-0 truncate bg-slate-900 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-200 focus:outline-none transition">
						<option value="ALL">Все темы</option>
						<option v-for="t in availableTopicsForFilter" :key="t.id" :value="String(t.id)">
							{{ t.title }}
						</option>
					</select>

					<select v-model="selectedTypeFilter" class="w-full min-w-0 truncate bg-slate-900 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-200 focus:outline-none transition">
						<option value="ALL">Все режимы</option>
						<option value="peer">Взаимооценка</option>
						<option value="self">Самооценка</option>
					</select>

					<button type="button" @click="loadResults" :disabled="isLoading || isRefreshing" class="w-full justify-center px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/50 text-xs font-bold text-slate-200 hover:text-amber-300 transition cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
						<svg :class="['w-4 h-4 text-amber-400 shrink-0', isLoading || isRefreshing ? 'animate-spin' : '']" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M21 12a9 9 0 1 1-2.64-6.36" />
							<polyline points="21 3 21 9 15 9" />
						</svg>
						<span>Обновить</span>
					</button>
				</div>

				<div v-if="actionError" class="mb-4 p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold">
					{{ actionError }}
				</div>
			</header>

			<!-- Сводные показатели -->
			<section class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
				<div class="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 flex items-center justify-between gap-4 shadow-lg shadow-black/20">
					<div>
						<div class="text-xs font-bold uppercase tracking-wider text-slate-400">Всего оценок</div>
						<div class="mt-1 text-3xl font-black text-white tabular-nums">{{ filteredEvaluations.length }}</div>
					</div>
					<div class="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center shrink-0">
						<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M9 11l3 3L22 4" />
							<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
						</svg>
					</div>
				</div>

				<div class="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 flex items-center justify-between gap-4 shadow-lg shadow-black/20">
					<div>
						<div class="text-xs font-bold uppercase tracking-wider text-slate-400">Средний балл</div>
						<div class="mt-1 text-3xl font-black text-amber-400 tabular-nums">{{ averageScore }}</div>
					</div>
					<div class="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
						<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
						</svg>
					</div>
				</div>

				<div class="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 flex items-center justify-between gap-4 shadow-lg shadow-black/20">
					<div>
						<div class="text-xs font-bold uppercase tracking-wider text-slate-400">Средний процент</div>
						<div class="mt-1 text-3xl font-black text-emerald-400 tabular-nums">{{ averagePercent }}%</div>
					</div>
					<div class="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
						<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
							<polyline points="16 7 22 7 22 13" />
						</svg>
					</div>
				</div>
			</section>

			<!-- Переключатель режима: Журнал с детализацией / Сводка по студентам -->
			<div class="flex flex-wrap items-center justify-between gap-3 mb-6">
				<div class="inline-flex p-1 rounded-2xl bg-slate-900 border border-slate-800">
					<button type="button" @click="viewMode = 'journal'" :class="['px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer inline-flex items-center gap-2', viewMode === 'journal' ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white']">
						<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
							<polyline points="14 2 14 8 20 8" />
							<line x1="16" y1="13" x2="8" y2="13" />
							<line x1="16" y1="17" x2="8" y2="17" />
						</svg>
						<span>Журнал и критерии ({{ filteredEvaluations.length }})</span>
					</button>

					<button type="button" @click="viewMode = 'summary'" :class="['px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer inline-flex items-center gap-2', viewMode === 'summary' ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white']">
						<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
							<circle cx="9" cy="7" r="4" />
							<path d="M23 21v-2a4 4 0 0 0-3-3.87" />
							<path d="M16 3.13a4 4 0 0 1 0 7.75" />
						</svg>
						<span>Сводка по студентам ({{ studentSummaries.length }})</span>
					</button>
				</div>

				<div class="relative w-full sm:w-80">
					<svg class="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<circle cx="11" cy="11" r="8" />
						<line x1="21" y1="21" x2="16.65" y2="16.65" />
					</svg>
					<input v-model.trim="searchQuery" type="text" placeholder="Поиск по студенту, предмету, теме..." class="w-full bg-slate-900/90 border border-slate-800 focus:border-amber-400 rounded-2xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition" />
				</div>
			</div>

			<!-- РЕЖИМ 1: ЖУРНАЛ ОЦЕНОК + ДЕТАЛЬНЫЙ ПРОСМОТР -->
			<div v-if="viewMode === 'journal'" class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
				<div class="lg:col-span-7 space-y-3">
					<article v-for="ev in filteredEvaluations" :key="ev.id" @click="selectedEvaluation = ev" :class="['p-4 rounded-3xl border transition-all cursor-pointer flex items-center justify-between gap-4 shadow-lg shadow-black/20', selectedEvaluation?.id === ev.id ? 'bg-slate-800/95 border-amber-400/80 ring-2 ring-amber-400/15' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700']">
						<div class="min-w-0 space-y-1.5">
							<div class="flex flex-wrap items-center gap-2">
								<span v-if="resolveEvaluationGroup(ev)" class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-slate-700">
									{{ resolveEvaluationGroup(ev) }}
								</span>

								<span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 truncate max-w-[240px]"> {{ ev.subjectTitle || 'Предмет' }} · {{ ev.topicTitle || 'Тема' }} </span>

								<span :class="['text-[11px] font-bold px-2.5 py-0.5 rounded-full border', ev.type === 'self' ? 'bg-sky-500/15 border-sky-400/30 text-sky-300' : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300']">
									{{ ev.type === 'self' ? 'Самооценка' : 'Взаимооценка' }}
								</span>
							</div>

							<div class="font-extrabold text-white text-base sm:text-lg truncate">
								{{ ev.targetName }}
								<span class="text-xs font-medium text-slate-400">
									← проверил(а) <strong class="text-slate-200">{{ ev.evaluatorName }}</strong>
								</span>
							</div>

							<div class="text-xs text-slate-400 flex flex-wrap items-center gap-3">
								<span>{{ formatDate(ev.createdAt) }}</span>
								<span>
									Выполнено критериев: <strong class="text-emerald-400">{{ passedCount(ev) }}</strong> из {{ (ev.details || []).length }}
								</span>
							</div>
						</div>

						<div class="shrink-0 flex items-center gap-3">
							<div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 flex flex-col items-center justify-center shadow-md shadow-amber-500/20">
								<span class="text-lg font-black leading-none tabular-nums">{{ ev.totalScore }}</span>
								<span class="text-[10px] font-bold opacity-80 leading-none mt-1 tabular-nums">/{{ ev.maxScore }}</span>
							</div>
						</div>
					</article>

					<div v-if="!filteredEvaluations.length" class="bg-slate-900/60 border border-dashed border-slate-800 rounded-3xl p-12 text-center text-slate-500 text-sm">По выбранным фильтрам оценок не найдено.</div>
				</div>

				<aside class="lg:col-span-5">
					<div v-if="selectedEvaluation" class="bg-slate-900/95 border border-slate-800 rounded-3xl p-6 shadow-xl shadow-black/30 lg:sticky lg:top-24">
						<div class="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
							<div class="min-w-0">
								<div class="text-xs font-bold text-amber-400 truncate">{{ selectedEvaluation.subjectTitle || 'Предмет' }} — {{ selectedEvaluation.topicTitle || 'Тема' }}</div>
								<h2 class="text-xl font-black text-white mt-1 truncate">
									{{ selectedEvaluation.targetName }}
								</h2>
								<p class="text-xs text-slate-400 mt-0.5">
									Оценил(а): <span class="text-slate-200 font-semibold">{{ selectedEvaluation.evaluatorName }}</span> ·
									<span :class="selectedEvaluation.type === 'self' ? 'text-sky-300 font-semibold' : 'text-emerald-300 font-semibold'">
										{{ selectedEvaluation.type === 'self' ? 'Самооценивание' : 'Взаимооценивание' }}
									</span>
								</p>
							</div>

							<div class="flex items-center gap-2 shrink-0">
								<div class="px-3.5 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-right">
									<div class="text-lg font-black text-amber-400 leading-none tabular-nums">{{ selectedEvaluation.totalScore }}/{{ selectedEvaluation.maxScore }}</div>
									<div class="text-[11px] font-bold text-emerald-400 mt-1 tabular-nums">{{ calcPercent(selectedEvaluation.totalScore, selectedEvaluation.maxScore) }}%</div>
								</div>

								<button
									v-if="isAdminMode && selectedEvaluation.id != null"
									type="button"
									@click="handleDelete(selectedEvaluation)"
									:disabled="deletingId === String(selectedEvaluation.id)"
									title="Удалить оценку"
									class="px-3 py-2.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold transition cursor-pointer disabled:opacity-45"
								>
									{{ deletingId === String(selectedEvaluation.id) ? '...' : 'Удалить' }}
								</button>
							</div>
						</div>

						<div class="mt-4 flex items-center justify-between text-xs text-slate-400 px-1">
							<span class="font-bold text-slate-300">Критерии и выбранные дескрипторы</span>
							<span>
								Выполнено: <strong class="text-emerald-400">{{ passedCount(selectedEvaluation) }}</strong> · Без баллов: <strong class="text-rose-400">{{ (selectedEvaluation.details || []).length - passedCount(selectedEvaluation) }}</strong>
							</span>
						</div>

						<div class="mt-3 space-y-2.5 max-h-[58vh] overflow-y-auto pr-1">
							<div
								v-for="(item, idx) in selectedEvaluation.details || []"
								:key="item.criterionId ?? idx"
								:class="['p-3.5 rounded-2xl border space-y-2 transition', isDetailPassed(item) ? 'bg-slate-950/80 border-emerald-500/40' : 'bg-slate-950/60 border-slate-800']"
							>
								<div class="flex items-start justify-between gap-3">
									<div class="flex items-start gap-3 min-w-0">
										<span class="shrink-0 w-7 h-7 rounded-xl bg-slate-800 text-slate-300 text-xs font-black flex items-center justify-center tabular-nums">
											{{ idx + 1 }}
										</span>
										<div class="min-w-0">
											<div class="text-sm font-bold text-white leading-snug">
												{{ item.title }}
											</div>
										</div>
									</div>

									<span :class="['shrink-0 px-2.5 py-1 rounded-xl text-xs font-black tabular-nums', isDetailPassed(item) ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-slate-900 text-slate-400 border border-slate-800']">
										{{ getDetailEarnedPoints(item) }} / {{ getDetailMaxPoints(item, selectedEvaluation) }} б.
									</span>
								</div>

								<!-- Выбранные дескрипторы по критерию -->
								<div v-if="getDetailSelectedDescriptors(item).length" class="pl-10 space-y-1">
									<div
										v-for="(desc, dIdx) in getDetailSelectedDescriptors(item)"
										:key="desc.id ?? dIdx"
										class="flex items-center justify-between gap-2 text-xs text-emerald-200/95 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-2.5 py-1.5"
									>
										<span class="leading-snug">✓ {{ desc.text }}</span>
										<span class="font-extrabold text-emerald-300 shrink-0 tabular-nums">+{{ desc.points }} б.</span>
									</div>
								</div>
								<div v-else-if="item.description && isDetailPassed(item)" class="pl-10 text-xs text-emerald-200/90">
									{{ item.description }}
								</div>
								<div v-else class="pl-10 text-[11px] text-slate-500">
									Дескрипторы не выбраны
								</div>
							</div>

							<div v-if="!(selectedEvaluation.details && selectedEvaluation.details.length)" class="text-center py-8 text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">Детализация критериев для этой оценки отсутствует.</div>
						</div>
					</div>

					<div v-else class="bg-slate-900/60 border border-dashed border-slate-800 rounded-3xl p-10 text-center text-slate-500 text-sm">Выберите оценку слева, чтобы открыть критерии и выбранные дескрипторы.</div>
				</aside>
			</div>

			<!-- РЕЖИМ 2: СВОДНАЯ ТАБЛИЦА ПО СТУДЕНТАМ -->
			<section v-else class="bg-slate-900/90 border border-slate-800 rounded-3xl overflow-hidden shadow-xl shadow-black/25">
				<div v-if="studentSummaries.length" class="overflow-x-auto">
					<table class="w-full text-left border-collapse">
						<thead>
							<tr class="border-b border-slate-800 bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-400">
								<th class="py-4 px-5">#</th>
								<th class="py-4 px-5">Студент</th>
								<th class="py-4 px-5 text-center">Оценок</th>
								<th class="py-4 px-5 text-center">Самооценка</th>
								<th class="py-4 px-5 text-center">Взаимооценка</th>
								<th class="py-4 px-5 text-right">Сумма баллов</th>
								<th class="py-4 px-5 text-right">Итог %</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-800/80 text-sm">
							<tr v-for="(row, idx) in studentSummaries" :key="row.key" class="hover:bg-slate-800/40 transition-colors">
								<td class="py-4 px-5 font-black text-amber-400 tabular-nums">{{ idx + 1 }}</td>
								<td class="py-4 px-5 font-extrabold text-white">
									{{ row.name }}
									<span v-if="row.group" class="ml-2 text-xs font-semibold text-sky-300">{{ row.group }}</span>
								</td>
								<td class="py-4 px-5 text-center text-slate-300 font-semibold tabular-nums">{{ row.count }}</td>
								<td class="py-4 px-5 text-center">
									<span v-if="row.selfAvg !== null" class="px-2.5 py-1 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-bold tabular-nums"> {{ row.selfAvg }}% </span>
									<span v-else class="text-slate-600">—</span>
								</td>
								<td class="py-4 px-5 text-center">
									<span v-if="row.peerAvg !== null" class="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold tabular-nums"> {{ row.peerAvg }}% </span>
									<span v-else class="text-slate-600">—</span>
								</td>
								<td class="py-4 px-5 text-right font-bold text-slate-200 tabular-nums">
									{{ row.totalScore }} <span class="text-slate-500 font-normal">/ {{ row.maxScore }}</span>
								</td>
								<td class="py-4 px-5 text-right">
									<span class="inline-block px-3 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-xs tabular-nums"> {{ row.overallPercent }}% </span>
								</td>
							</tr>
						</tbody>
					</table>
				</div>

				<div v-else class="p-12 text-center text-slate-500 text-sm">Нет данных для формирования сводки по выбранным фильтрам.</div>
			</section>
		</div>
	</div>
</template>
