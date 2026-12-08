<template>
	<div class="max-w-4xl mx-auto px-4 sm:px-6 py-8">
		<!-- Шапка страницы редактирования -->
		<header class="mb-8 flex flex-wrap items-start justify-between gap-4">
			<div>
				<div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-bold text-amber-300 mb-2">
					<svg class="w-3.5 h-3.5 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
						<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
					</svg>
					<span>Редактирование протокола</span>
				</div>

				<h1 class="text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Редактирование оценки</h1>
				<p class="mt-1 text-sm text-slate-400">Измените отметки «Да / Нет» по критериям или данные записи и сохраните обновление</p>
			</div>

			<RouterLink to="/results" class="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 hover:border-amber-400/50 text-xs font-bold text-slate-200 hover:text-amber-300 transition inline-flex items-center gap-2 shrink-0">
				<svg class="w-4 h-4 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
					<line x1="19" y1="12" x2="5" y2="12" />
					<polyline points="12 19 5 12 12 5" />
				</svg>
				<span>К итогам</span>
			</RouterLink>
		</header>

		<!-- Загрузка / ошибка -->
		<div v-if="isLoading" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-14 flex flex-col items-center justify-center gap-3 text-slate-400">
			<svg class="w-9 h-9 text-amber-400 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
				<path d="M21 12a9 9 0 1 1-6.219-8.56" />
			</svg>
			<span class="text-sm font-medium">Загружаем сохранённые оценки...</span>
		</div>

		<div v-else-if="fatalError" class="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-3xl p-6 text-center">
			<p class="font-bold">Ошибка загрузки</p>
			<p class="text-sm text-rose-300/80 mt-1">{{ fatalError }}</p>
		</div>

		<div v-else class="space-y-6">
			<!-- Выбор оценки для редактирования -->
			<section class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl shadow-black/25">
				<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> 1. Выберите запись оценки </label>
				<select v-model="selectedEvalId" @change="selectEvaluationById(selectedEvalId)" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white focus:outline-none transition">
					<option value="" disabled>-- Выберите оценку --</option>
					<option v-for="ev in evaluations" :key="ev.id" :value="String(ev.id)">{{ ev.targetName }} · {{ ev.topicTitle }} ({{ ev.totalScore }}/{{ ev.maxScore }} б.) · {{ formatDate(ev.createdAt) }}</option>
				</select>
			</section>

			<!-- Форма редактирования выбранной оценки -->
			<section v-if="form.id" class="space-y-6">
				<div class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl shadow-black/25">
					<div class="flex flex-wrap items-center justify-between gap-2 mb-4">
						<span class="text-xs font-bold uppercase tracking-wider text-slate-400"> 2. Параметры записи </span>
						<span :class="['text-xs font-bold px-3 py-1 rounded-full border', form.type === 'self' ? 'bg-sky-500/15 border-sky-400/30 text-sky-300' : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300']">
							{{ form.type === 'self' ? 'Самооценивание' : 'Взаимооценивание' }}
						</span>
					</div>

					<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">Предмет</label>
							<input v-model.trim="form.subjectTitle" type="text" required class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none" />
						</div>

						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">Тема</label>
							<input v-model.trim="form.topicTitle" type="text" required class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none" />
						</div>

						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">Кто оценивал</label>
							<select v-model="form.evaluatorId" @change="syncStudentName('evaluator')" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none">
								<option v-if="!hasStudentOption(form.evaluatorId)" :value="String(form.evaluatorId)">
									{{ form.evaluatorName }}
								</option>
								<option v-for="st in students" :key="st.id" :value="String(st.id)">{{ st.name }} {{ st.group ? `· ${st.group}` : '' }}</option>
							</select>
						</div>

						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">Кого оценивали</label>
							<select v-model="form.targetId" @change="syncStudentName('target')" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none">
								<option v-if="!hasStudentOption(form.targetId)" :value="String(form.targetId)">
									{{ form.targetName }}
								</option>
								<option v-for="st in students" :key="st.id" :value="String(st.id)">{{ st.name }} {{ st.group ? `· ${st.group}` : '' }}</option>
							</select>
						</div>
					</div>
				</div>

				<!-- Редактирование критериев Да / Нет -->
				<div class="space-y-4">
					<div class="flex flex-wrap items-center justify-between gap-3 px-1">
						<div>
							<h2 class="text-lg font-extrabold text-white">Критерии оценки</h2>
							<p class="text-xs text-slate-400">Нажмите на карточку, чтобы переключить «Да» или «Нет»</p>
						</div>

						<div class="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2 text-sm font-bold text-slate-200 flex items-center gap-2">
							<svg class="w-4 h-4 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
								<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
							</svg>
							<span>Итого:</span>
							<span class="text-amber-400 font-black text-base tabular-nums">{{ recalculatedScore }}</span>
							<span class="text-slate-500">/ {{ recalculatedMax }}</span>
						</div>
					</div>

					<article v-for="(item, idx) in form.details" :key="item.criterionId ?? idx" @click="item.passed = !item.passed" :class="['cursor-pointer rounded-3xl p-4 sm:p-5 border transition-all flex items-center justify-between gap-4 select-none shadow-lg shadow-black/20', item.passed ? 'bg-slate-900 border-emerald-500/60' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700']">
						<div class="flex items-start gap-4 min-w-0">
							<div :class="['shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center font-black text-sm tabular-nums transition', item.passed ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950' : 'bg-slate-800 text-slate-300 border border-slate-700']">
								{{ idx + 1 }}
							</div>

							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<h3 class="font-extrabold text-base text-white leading-snug">
										{{ item.title }}
									</h3>
									<span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30"> +{{ item.points || 1 }} б. </span>
								</div>
								<p class="mt-0.5 text-xs text-slate-400">
									Баллов засчитано:
									<span :class="item.passed ? 'text-emerald-400 font-bold' : 'text-slate-500'">
										{{ item.passed ? Number(item.points) || 1 : 0 }}
									</span>
								</p>
							</div>
						</div>

						<div class="shrink-0 flex items-center gap-3">
							<span :class="['text-xs font-extrabold uppercase tracking-wider', item.passed ? 'text-emerald-400' : 'text-slate-500']">
								{{ item.passed ? 'Да' : 'Нет' }}
							</span>

							<div :class="['w-11 h-11 rounded-2xl flex items-center justify-center border-2 transition', item.passed ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'bg-slate-950 border-slate-700 text-slate-600']">
								<svg v-if="item.passed" class="w-6 h-6 stroke-[3]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
									<polyline points="20 6 9 17 4 12" />
								</svg>
								<svg v-else class="w-5 h-5 stroke-[2.4]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
									<line x1="18" y1="6" x2="6" y2="18" />
									<line x1="6" y1="6" x2="18" y2="18" />
								</svg>
							</div>
						</div>
					</article>
				</div>

				<!-- Уведомление -->
				<div v-if="noticeMessage" :class="['p-4 rounded-2xl border text-sm font-semibold', noticeType === 'success' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-300']">
					{{ noticeMessage }}
				</div>

				<!-- Кнопка сохранения -->
				<button type="button" @click="saveEditedEvaluation" :disabled="isSaving" class="w-full py-4 px-6 rounded-2xl font-black text-base text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-50">
					{{ isSaving ? 'Сохранение...' : `Сохранить изменения (${recalculatedScore} из ${recalculatedMax} баллов)` }}
				</button>
			</section>

			<div v-else class="bg-slate-900/60 border border-dashed border-slate-800 rounded-3xl p-10 text-center text-slate-500 text-sm">Сохранённых оценок пока нет.</div>
		</div>
	</div>
</template>

<script setup>
import { reactive, ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const route = useRoute()
const evalStore = useEvalStore()
const { isLoading, isSubmitting: isSaving, fatalError, config, evaluations } = storeToRefs(evalStore)

const students = computed(() => config.value.students || [])
const selectedEvalId = ref('')
const noticeMessage = ref('')
const noticeType = ref('success')

const form = reactive({
	id: '',
	subjectId: 1,
	subjectTitle: '',
	topicId: 1,
	topicTitle: '',
	evaluatorId: '',
	evaluatorName: '',
	evaluatorGroup: '',
	targetId: '',
	targetName: '',
	targetGroup: '',
	type: 'peer',
	details: [],
	createdAt: '',
})

const applyEvaluationToForm = (ev) => {
	if (!ev) {
		form.id = ''
		form.details = []
		return
	}
	form.id = String(ev.id)
	form.subjectId = ev.subjectId ?? 1
	form.subjectTitle = ev.subjectTitle || ''
	form.topicId = ev.topicId ?? 1
	form.topicTitle = ev.topicTitle || ''
	form.evaluatorId = String(ev.evaluatorId ?? '')
	form.evaluatorName = ev.evaluatorName || ''
	form.evaluatorGroup = ev.evaluatorGroup || ''
	form.targetId = String(ev.targetId ?? '')
	form.targetName = ev.targetName || ''
	form.targetGroup = ev.targetGroup || ''
	form.type = ev.type === 'self' ? 'self' : 'peer'
	form.createdAt = ev.createdAt || new Date().toISOString()
	form.details = Array.isArray(ev.details)
		? ev.details.map((d, index) => ({
				criterionId: d.criterionId ?? index + 1,
				title: d.title || `Критерий ${index + 1}`,
				points: Number(d.points) || 1,
				passed: Boolean(d.passed),
			}))
		: []
}

const selectEvaluationById = (id) => {
	noticeMessage.value = ''
	const found = evaluations.value.find((e) => String(e.id) === String(id))
	selectedEvalId.value = found ? String(found.id) : ''
	applyEvaluationToForm(found || null)
}

onMounted(async () => {
	await evalStore.fetchAll()
	const queryId = route?.query?.id ? String(route.query.id) : ''
	const initialEv = (queryId && evaluations.value.find((e) => String(e.id) === queryId)) || evaluations.value[0] || null

	if (initialEv) {
		selectedEvalId.value = String(initialEv.id)
		applyEvaluationToForm(initialEv)
	}
})

watch(evaluations, (list) => {
	if (!list.length) {
		selectedEvalId.value = ''
		applyEvaluationToForm(null)
		return
	}
	if (!form.id) {
		const queryId = route?.query?.id ? String(route.query.id) : ''
		const initial = (queryId && list.find((e) => String(e.id) === queryId)) || list[0]
		selectedEvalId.value = String(initial.id)
		applyEvaluationToForm(initial)
	}
})

const hasStudentOption = (id) => students.value.some((s) => String(s.id) === String(id))

const syncStudentName = (role) => {
	if (role === 'evaluator') {
		const st = students.value.find((s) => String(s.id) === String(form.evaluatorId))
		if (st) {
			form.evaluatorName = st.name
			form.evaluatorGroup = st.group || form.evaluatorGroup || ''
		}
	} else {
		const st = students.value.find((s) => String(s.id) === String(form.targetId))
		if (st) {
			form.targetName = st.name
			form.targetGroup = st.group || ''
		}
	}
}

const recalculatedScore = computed(() => form.details.reduce((sum, item) => (item.passed ? sum + (Number(item.points) || 1) : sum), 0))

const recalculatedMax = computed(() => form.details.reduce((sum, item) => sum + (Number(item.points) || 1), 0))

const saveEditedEvaluation = async () => {
	if (!form.id || isSaving.value) return
	noticeMessage.value = ''

	const targetStudent = students.value.find((s) => String(s.id) === String(form.targetId))
	const evaluatorStudent = students.value.find((s) => String(s.id) === String(form.evaluatorId))

	const payload = {
		id: form.id,
		subjectId: form.subjectId,
		subjectTitle: form.subjectTitle,
		topicId: form.topicId,
		topicTitle: form.topicTitle,
		evaluatorId: String(form.evaluatorId),
		evaluatorName: form.evaluatorName,
		evaluatorGroup: evaluatorStudent?.group || form.evaluatorGroup || '',
		targetId: String(form.targetId),
		targetName: form.targetName,
		targetGroup: targetStudent?.group || form.targetGroup || '',
		type: form.type,
		totalScore: recalculatedScore.value,
		maxScore: recalculatedMax.value,
		details: form.details.map((item) => ({
			criterionId: item.criterionId,
			title: item.title,
			points: Number(item.points) || 1,
			passed: Boolean(item.passed),
		})),
		createdAt: form.createdAt,
		updatedAt: new Date().toISOString(),
	}

	try {
		await evalStore.updateEvaluation(form.id, payload)
		noticeType.value = 'success'
		noticeMessage.value = `Оценка для ${form.targetName} обновлена (${recalculatedScore.value} из ${recalculatedMax.value} баллов).`
	} catch (err) {
		noticeType.value = 'error'
		noticeMessage.value = err?.message || 'Ошибка при сохранении изменений'
	}
}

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
