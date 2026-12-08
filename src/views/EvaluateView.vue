<script setup>
import { ref, computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const evalStore = useEvalStore()
const { isLoading, isSubmitting, fatalError, config } = storeToRefs(evalStore)

const selectedSubjectId = ref('')
const selectedTopicId = ref('')
const selectedGroup = ref('')
const groupPinInput = ref('')
const unlockedGroup = ref('')
const pinError = ref('')
const evaluatorId = ref('')
const answers = ref({})

const noticeMessage = ref('')
const noticeType = ref('success')

const topicsForSubject = computed(() => config.value.topics.filter((t) => String(t.subjectId) === String(selectedSubjectId.value)))

const selectedSubject = computed(() => config.value.subjects.find((s) => String(s.id) === String(selectedSubjectId.value)) || null)

const selectedTopic = computed(() => config.value.topics.find((t) => String(t.id) === String(selectedTopicId.value)) || null)

const activeMode = computed(() => (selectedTopic.value?.mode === 'self' ? 'self' : 'peer'))

const getDescriptorsForCriterion = (crit, idx = 0) => {
	const fallbackPoints = Math.max(1, Number(crit?.points) || 1)
	if (Array.isArray(crit?.descriptors) && crit.descriptors.length) {
		return crit.descriptors.map((d, dIdx) => ({
			id: String(d?.id ?? `desc_${idx}_${dIdx}`),
			text: String(d?.text ?? d ?? '').trim(),
			points: Math.max(1, Number(d?.points) || (dIdx === 0 ? fallbackPoints : 1)),
		}))
	}
	if (typeof crit?.description === 'string' && crit.description.trim()) {
		return [
			{
				id: `desc_legacy_${idx}`,
				text: crit.description.trim(),
				points: fallbackPoints,
			},
		]
	}
	return []
}

const topicCriteria = computed(() => {
	const raw = Array.isArray(selectedTopic.value?.criteria) ? selectedTopic.value.criteria : []
	return raw.map((c, idx) => {
		const descriptors = getDescriptorsForCriterion(c, idx)
		const maxPoints = descriptors.reduce((sum, d) => sum + d.points, 0)
		return {
			...c,
			id: String(c.id ?? `crit_${idx}`),
			descriptors,
			maxPoints,
		}
	})
})

const isGroupUnlocked = computed(() => Boolean(selectedGroup.value) && unlockedGroup.value === selectedGroup.value)

const groupTopicPairs = computed(() => evalStore.getGroupTopicPairs(selectedTopicId.value, selectedGroup.value))

const isPeerPairingsMissing = computed(() => Boolean(selectedTopic.value) && activeMode.value === 'peer' && isGroupUnlocked.value && groupTopicPairs.value.length === 0)

const isStudentLockedForActiveMode = (studentId) => {
	if (!selectedTopicId.value || !studentId) return false
	return evalStore.hasSubmittedMode(selectedTopicId.value, selectedGroup.value, studentId, activeMode.value)
}

const isCurrentEvaluatorLocked = computed(() => Boolean(evaluatorId.value) && isStudentLockedForActiveMode(evaluatorId.value))

const getStudentStatusLabel = (studentId) => {
	if (!selectedTopicId.value || !studentId) return ''
	const selfDone = evalStore.hasSubmittedMode(selectedTopicId.value, selectedGroup.value, studentId, 'self')
	const peerDone = evalStore.hasSubmittedMode(selectedTopicId.value, selectedGroup.value, studentId, 'peer')

	if (activeMode.value === 'self') {
		return selfDone ? ' [заблокировано]' : ''
	}
	if (peerDone) {
		return ' [заблокировано]'
	}
	if (selfDone) {
		return ' [Самооценка сдана; взаимооценка доступна]'
	}
	return ''
}

const studentsInSelectedGroup = computed(() => {
	if (!isGroupUnlocked.value) return []
	return config.value.students.filter((s) => s.group === selectedGroup.value)
})

const assignedPair = computed(() => {
	if (!evaluatorId.value) return null
	return groupTopicPairs.value.find((p) => String(p.evaluatorId) === String(evaluatorId.value)) || null
})

const assignedTargetStudent = computed(() => {
	if (!evaluatorId.value) return null
	if (activeMode.value === 'self') {
		return config.value.students.find((s) => String(s.id) === String(evaluatorId.value)) || null
	}
	if (!assignedPair.value) return null
	return (
		config.value.students.find((s) => String(s.id) === String(assignedPair.value.targetId)) || {
			id: assignedPair.value.targetId,
			name: assignedPair.value.targetName,
			group: selectedGroup.value,
		}
	)
})

const targetId = computed(() => (assignedTargetStudent.value ? String(assignedTargetStudent.value.id) : ''))

const canFillCriteria = computed(() => Boolean(selectedTopic.value) && isGroupUnlocked.value && !isPeerPairingsMissing.value && Boolean(evaluatorId.value) && Boolean(targetId.value) && !isCurrentEvaluatorLocked.value)

const getExpectedPinForGroup = (grp) => {
	const pins = config.value.groupPins || {}
	if (Object.prototype.hasOwnProperty.call(pins, grp) && String(pins[grp]).trim() !== '') {
		return String(pins[grp]).trim()
	}
	return '1234'
}

const resetAnswers = () => {
	const next = {}
	topicCriteria.value.forEach((c) => {
		next[c.id] = []
	})
	answers.value = next
}

onMounted(async () => {
	await evalStore.fetchAll()
	if (config.value.groups.length && !selectedGroup.value) {
		selectedGroup.value = config.value.groups[0]
	}
})

const handleSubjectChange = () => {
	selectedTopicId.value = ''
	evaluatorId.value = ''
	noticeMessage.value = ''
	resetAnswers()
}

const handleTopicChange = () => {
	evaluatorId.value = ''
	noticeMessage.value = ''
	resetAnswers()
}

const handleGroupSelectChange = () => {
	unlockedGroup.value = ''
	groupPinInput.value = ''
	pinError.value = ''
	evaluatorId.value = ''
	noticeMessage.value = ''
}

const unlockSelectedGroup = () => {
	pinError.value = ''
	if (!selectedGroup.value) {
		pinError.value = 'Выберите группу.'
		return
	}
	const expectedPin = getExpectedPinForGroup(selectedGroup.value)
	if (groupPinInput.value.trim() === expectedPin) {
		unlockedGroup.value = selectedGroup.value
		groupPinInput.value = ''
		evaluatorId.value = ''
	} else {
		pinError.value = `Неверный пароль для группы ${selectedGroup.value}.`
	}
}

const relockSelectedGroup = () => {
	unlockedGroup.value = ''
	groupPinInput.value = ''
	pinError.value = ''
	evaluatorId.value = ''
}

const handleEvaluatorChange = () => {
	noticeMessage.value = ''
	resetAnswers()
}

const isDescriptorSelected = (criterionId, descriptorId) => {
	const list = answers.value[criterionId]
	return Array.isArray(list) && list.includes(String(descriptorId))
}

const toggleDescriptor = (criterionId, descriptorId) => {
	if (isCurrentEvaluatorLocked.value || isSubmitting.value) return
	const cId = String(criterionId)
	const dId = String(descriptorId)
	const currentList = Array.isArray(answers.value[cId]) ? [...answers.value[cId]] : []
	const idx = currentList.indexOf(dId)
	if (idx === -1) {
		currentList.push(dId)
	} else {
		currentList.splice(idx, 1)
	}
	answers.value = {
		...answers.value,
		[cId]: currentList,
	}
}

const getSelectedDescriptorsForCriterion = (crit) => {
	const selectedIds = Array.isArray(answers.value[crit.id]) ? answers.value[crit.id] : []
	return crit.descriptors.filter((d) => selectedIds.includes(d.id))
}

const getCriterionScore = (crit) => {
	return getSelectedDescriptorsForCriterion(crit).reduce((sum, d) => sum + d.points, 0)
}

const currentScore = computed(() => topicCriteria.value.reduce((sum, c) => sum + getCriterionScore(c), 0))

const maxScore = computed(() => topicCriteria.value.reduce((sum, c) => sum + c.maxPoints, 0))

const submitEvaluation = async () => {
	if (!canFillCriteria.value || isSubmitting.value) return

	const evStudent = config.value.students.find((s) => String(s.id) === String(evaluatorId.value))
	const tgStudent = assignedTargetStudent.value
	const targetDisplayName = tgStudent?.name || 'Неизвестно'
	const modeLabel = activeMode.value === 'self' ? 'самооценка' : 'взаимооценка'

	const confirmText = currentScore.value === 0 ? `Внимание: у вас набрано 0 баллов (не выбран ни один дескриптор).\n\nВы оцениваете: ${targetDisplayName}\nТема: ${selectedTopic.value.title} (${modeLabel})\n\nВсё равно сохранить оценку 0 из ${maxScore.value}?` : `Подтвердить отправку оценки?\n\nВы оцениваете: ${targetDisplayName}\nТема: ${selectedTopic.value.title} (${modeLabel})\nБаллы: ${currentScore.value} из ${maxScore.value}`

	if (!window.confirm(confirmText)) return

	noticeMessage.value = ''

	const details = topicCriteria.value.map((c) => {
		const chosenDescriptors = getSelectedDescriptorsForCriterion(c)
		const score = chosenDescriptors.reduce((sum, d) => sum + d.points, 0)
		return {
			criterionId: c.id,
			title: c.title,
			points: score,
			maxPoints: c.maxPoints,
			passed: chosenDescriptors.length > 0,
			selectedDescriptors: chosenDescriptors.map((d) => ({
				id: d.id,
				text: d.text,
				points: d.points,
			})),
			description: chosenDescriptors.map((d) => `${d.text} (+${d.points} б.)`).join('; '),
		}
	})

	const payload = {
		subjectId: selectedSubject.value.id,
		subjectTitle: selectedSubject.value.title,
		topicId: selectedTopic.value.id,
		topicTitle: selectedTopic.value.title,
		evaluatorId: String(evaluatorId.value),
		evaluatorName: evStudent?.name || 'Неизвестно',
		evaluatorGroup: evStudent?.group || selectedGroup.value || '',
		targetId: String(targetId.value),
		targetName: targetDisplayName,
		targetGroup: tgStudent?.group || selectedGroup.value || '',
		type: activeMode.value,
		totalScore: currentScore.value,
		maxScore: maxScore.value,
		details,
		createdAt: new Date().toISOString(),
	}

	try {
		await evalStore.submitEvaluation(payload)
		noticeType.value = 'success'
		noticeMessage.value = activeMode.value === 'self' ? `Самооценка по теме «${selectedTopic.value.title}» сохранена. Взаимооценка по этой теме остаётся доступной.` : `Взаимооценка по теме «${selectedTopic.value.title}» сохранена.`
		resetAnswers()
	} catch (err) {
		noticeType.value = 'error'
		noticeMessage.value = err?.message || 'Не удалось сохранить оценку'
	}
}
</script>

<template>
	<div class="max-w-6xl mx-auto px-4 sm:px-6 py-8">
		<!-- Заголовок страницы добавления оценки -->
		<header class="mb-8 text-center">
			<div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-bold text-amber-300 mb-3">
				<svg class="w-3.5 h-3.5 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
					<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
				</svg>
				<span v-if="selectedTopic">
					{{ activeMode === 'self' ? 'Режим темы: Самооценивание (оценка себя)' : 'Режим темы: Взаимооценивание (по назначенной паре)' }}
				</span>
				<span v-else>Новая оценка по критериям и дескрипторам</span>
			</div>

			<h1 class="text-3xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Добавление оценки</h1>
			<p class="mt-2 text-sm text-slate-400">Отмечайте дескрипторы критериев — баллы за критерий и итоговый балл суммируются автоматически</p>
		</header>

		<!-- Состояние загрузки -->
		<div v-if="isLoading" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-14 flex flex-col items-center justify-center gap-3 text-slate-400">
			<svg class="w-9 h-9 text-amber-400 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
				<path d="M21 12a9 9 0 1 1-6.219-8.56" />
			</svg>
			<span class="text-sm font-medium">Загружаем предметы, темы, студентов и пары...</span>
		</div>

		<!-- Ошибка загрузки -->
		<div v-else-if="fatalError" class="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-3xl p-6 text-center">
			<p class="font-bold">Ошибка соединения с API</p>
			<p class="text-sm text-rose-300/80 mt-1">{{ fatalError }}</p>
		</div>

		<!-- Форма добавления оценки -->
		<div v-else class="space-y-6">
			<section class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl shadow-black/25">
				<div class="grid grid-cols-1 md:grid-cols-2 gap-5">
					<div>
						<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> 1. Предмет </label>
						<select v-model="selectedSubjectId" @change="handleSubjectChange" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white focus:outline-none transition">
							<option value="" disabled>-- Выберите предмет --</option>
							<option v-for="subj in config.subjects" :key="subj.id" :value="String(subj.id)">
								{{ subj.title }}
							</option>
						</select>
					</div>

					<div>
						<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> 2. Тема </label>
						<select v-model="selectedTopicId" @change="handleTopicChange" :disabled="!selectedSubjectId" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white focus:outline-none transition disabled:opacity-45">
							<option value="" disabled>-- Выберите тему --</option>
							<option v-for="topic in topicsForSubject" :key="topic.id" :value="String(topic.id)">{{ topic.title }} ({{ topic.mode === 'self' ? 'Самооценка' : 'Взаимооценка' }})</option>
						</select>
					</div>
				</div>

				<!-- Выбор группы по паролю и студента -->
				<div v-if="selectedTopic" class="mt-6 pt-6 border-t border-slate-800">
					<div class="flex flex-wrap items-center justify-between gap-2 mb-4">
						<span class="text-xs font-bold uppercase tracking-wider text-slate-400"> 3. Группа и назначение </span>
						<span :class="['text-xs font-bold px-3 py-1 rounded-full border', activeMode === 'self' ? 'bg-sky-500/15 border-sky-400/30 text-sky-300' : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300']">
							{{ activeMode === 'self' ? 'Самооценивание (себя)' : 'Взаимооценивание (по паре)' }}
						</span>
					</div>

					<div class="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 mb-5">
						<div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
							<div class="md:col-span-5">
								<label class="block text-xs font-semibold text-slate-300 mb-1.5"> Группа </label>
								<select v-model="selectedGroup" @change="handleGroupSelectChange" class="w-full bg-slate-900 border border-slate-700/90 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none transition">
									<option value="" disabled>-- Выберите группу --</option>
									<option v-for="grp in config.groups" :key="grp" :value="grp">{{ grp }}</option>
								</select>
							</div>

							<template v-if="!isGroupUnlocked">
								<div class="md:col-span-4">
									<label class="block text-xs font-semibold text-slate-300 mb-1.5"> Пароль группы </label>
									<input v-model="groupPinInput" @input="pinError = ''" @keyup.enter="unlockSelectedGroup" type="password" autocomplete="off" placeholder="Пароль группы..." class="w-full bg-slate-900 border border-slate-700/90 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition" />
								</div>

								<div class="md:col-span-3">
									<button type="button" @click="unlockSelectedGroup" :disabled="!selectedGroup" class="w-full py-2.5 px-4 rounded-xl font-black text-xs text-slate-950 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 transition cursor-pointer disabled:opacity-45">Открыть группу</button>
								</div>
							</template>

							<template v-else>
								<div class="md:col-span-7 flex items-center justify-between gap-3 py-1">
									<span class="inline-flex items-center gap-2 text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-3 py-2 rounded-xl">
										<svg class="w-4 h-4 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
											<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
											<path d="M7 11V7a5 5 0 0 1 9.9-1" />
										</svg>
										<span>Группа {{ selectedGroup }} открыта</span>
									</span>

									<button type="button" @click="relockSelectedGroup" class="text-xs font-bold text-slate-300 hover:text-amber-300 bg-slate-900 border border-slate-700/90 px-3 py-2 rounded-xl transition cursor-pointer">Сменить группу</button>
								</div>
							</template>
						</div>

						<p v-if="pinError" class="mt-2.5 text-xs font-semibold text-rose-300">
							{{ pinError }}
						</p>
					</div>

					<!-- Ранняя подсказка, если для peer в этой теме и группе ещё не сгенерированы пары -->
					<div v-if="isPeerPairingsMissing" class="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/40 text-amber-200 text-sm">
						<p class="font-bold">Пары для взаимооценивания ещё не сгенерированы</p>
						<p class="text-xs text-amber-300/85 mt-1">Для темы «{{ selectedTopic.title }}» и группы {{ selectedGroup }} пока нет сгенерированных пар. Сгенерируйте их в панели администратора и сохраните изменения.</p>
					</div>

					<div v-else-if="isGroupUnlocked" class="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">
								{{ activeMode === 'self' ? 'Выберите себя' : 'Кто оценивает' }}
							</label>
							<select v-model="evaluatorId" @change="handleEvaluatorChange" class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white focus:outline-none transition">
								<option value="" disabled>-- Выберите студента --</option>
								<option v-for="st in studentsInSelectedGroup" :key="st.id" :value="String(st.id)">{{ st.name }}{{ getStudentStatusLabel(st.id) }}</option>
							</select>
						</div>

						<div>
							<label class="block text-xs font-semibold text-slate-300 mb-1.5">
								{{ activeMode === 'self' ? 'Оцениваемый (себя)' : 'Кого оцениваете (по назначенной паре)' }}
							</label>
							<div class="w-full min-h-[46px] bg-slate-950/90 border border-slate-800 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
								<template v-if="!evaluatorId">
									<span class="text-sm text-slate-500">-- Сначала выберите себя --</span>
								</template>
								<template v-else-if="assignedTargetStudent">
									<span class="text-sm font-extrabold text-emerald-300 truncate">
										{{ assignedTargetStudent.name }}
									</span>
									<span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 shrink-0">
										{{ activeMode === 'self' ? 'Сам себя' : 'Назначено' }}
									</span>
								</template>
								<template v-else>
									<span class="text-xs font-semibold text-rose-300"> Для выбранного студента пара не найдена в сгенерированном списке </span>
								</template>
							</div>
						</div>
					</div>
				</div>
			</section>

			<!-- Блокировка для текущего режима оценки -->
			<div v-if="selectedTopic && isGroupUnlocked && !isPeerPairingsMissing && evaluatorId && isCurrentEvaluatorLocked" class="bg-rose-950/35 border border-rose-500/45 rounded-3xl p-6 text-center space-y-1.5">
				<p class="text-base font-black text-rose-200">{{ activeMode === 'self' ? 'Самооценка' : 'Взаимооценка' }} по теме «{{ selectedTopic.title }}» уже отправлена</p>
				<p class="text-xs text-rose-300/85">Этот вид оценки по выбранной теме уже сдан — повторная отправка недоступна.</p>
			</div>

			<!-- Уведомление об отправке -->
			<div v-if="noticeMessage" :class="['p-4 rounded-2xl border text-sm font-semibold', noticeType === 'success' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-300']">
				{{ noticeMessage }}
			</div>

			<!-- Критерии и дескрипторы -->
			<section v-if="canFillCriteria" class="space-y-4">
				<div class="flex flex-wrap items-center justify-between gap-3 px-1">
					<div>
						<h2 class="text-lg font-extrabold text-white">
							Критерии темы: <span class="text-amber-400">{{ selectedTopic.title }}</span>
						</h2>
						<p class="text-xs text-slate-400">
							Группа <span class="text-sky-300 font-semibold">{{ selectedGroup }}</span> · оцениваемый: <span class="text-emerald-300 font-semibold">{{ assignedTargetStudent?.name }}</span>
						</p>
					</div>

					<div class="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2 text-sm font-bold text-slate-200 flex items-center gap-2">
						<svg class="w-4 h-4 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
							<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
						</svg>
						<span>Баллы:</span>
						<span class="text-amber-400 font-black text-base tabular-nums">{{ currentScore }}</span>
						<span class="text-slate-500">/ {{ maxScore }}</span>
					</div>
				</div>

				<article v-for="(crit, idx) in topicCriteria" :key="crit.id" :class="['rounded-3xl p-4 sm:p-5 border transition-all space-y-3.5 shadow-lg shadow-black/20', getCriterionScore(crit) > 0 ? 'bg-slate-900 border-emerald-500/50' : 'bg-slate-900/90 border-slate-800']">
					<div class="flex items-start justify-between gap-4">
						<div class="flex items-start gap-4 min-w-0">
							<div :class="['shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center font-black text-base tabular-nums transition', getCriterionScore(crit) > 0 ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20' : 'bg-slate-800 text-slate-300 border border-slate-700']">
								{{ idx + 1 }}
							</div>

							<div class="min-w-0">
								<h3 class="font-extrabold text-base sm:text-lg text-white leading-snug">
									{{ crit.title }}
								</h3>
								<p class="mt-0.5 text-xs text-slate-400">Выберите выполненные дескрипторы</p>
							</div>
						</div>

						<span class="shrink-0 text-xs font-extrabold px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 tabular-nums"> {{ getCriterionScore(crit) }} / {{ crit.maxPoints }} б. </span>
					</div>

					<!-- Список дескрипторов критерия -->
					<div class="sm:pl-15 space-y-2">
						<div v-for="desc in crit.descriptors" :key="desc.id" @click="toggleDescriptor(crit.id, desc.id)" :class="['cursor-pointer rounded-2xl px-3.5 py-2.5 border transition flex items-center justify-between gap-3 select-none', isDescriptorSelected(crit.id, desc.id) ? 'bg-emerald-500/15 border-emerald-400/60 text-white' : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-700']">
							<div class="flex items-center gap-3 min-w-0">
								<div :class="['w-6 h-6 rounded-lg flex items-center justify-center border transition shrink-0', isDescriptorSelected(crit.id, desc.id) ? 'bg-emerald-400 border-emerald-300 text-slate-950' : 'bg-slate-900 border-slate-700 text-transparent']">
									<svg class="w-4 h-4 stroke-[3]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
										<polyline points="20 6 9 17 4 12" />
									</svg>
								</div>
								<span class="text-xs sm:text-sm font-medium leading-snug">
									{{ desc.text }}
								</span>
							</div>

							<span :class="['text-xs font-extrabold px-2.5 py-0.5 rounded-full shrink-0 tabular-nums', isDescriptorSelected(crit.id, desc.id) ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40' : 'bg-slate-900 text-amber-300 border border-slate-800']"> +{{ desc.points }} б. </span>
						</div>
					</div>
				</article>

				<!-- Короткая сводка перед отправкой -->
				<div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm">
					<div class="text-slate-300">
						Вы оцениваете: <span class="font-extrabold text-emerald-300">{{ assignedTargetStudent?.name }}</span>
						<span class="text-slate-500"> · </span>
						Тема: <span class="font-bold text-white">{{ selectedTopic.title }}</span>
					</div>
					<div class="font-extrabold text-amber-300 shrink-0 tabular-nums">Баллы: {{ currentScore }} / {{ maxScore }}</div>
				</div>

				<!-- Предупреждение при 0 баллов -->
				<div v-if="currentScore === 0" class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-amber-200 text-xs font-semibold">Набрано 0 баллов — не выбран ни один дескриптор. Проверьте, не забыли ли отметить выполненные пункты перед сохранением.</div>

				<!-- Кнопка отправки -->
				<button type="button" @click="submitEvaluation" :disabled="isSubmitting || !topicCriteria.length" class="w-full py-4 px-6 rounded-2xl font-black text-base text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-50">
					{{ isSubmitting ? 'Сохранение...' : `Сохранить оценку (${currentScore} из ${maxScore} баллов)` }}
				</button>
			</section>

			<div v-else-if="!isCurrentEvaluatorLocked && !isPeerPairingsMissing" class="bg-slate-900/60 border border-dashed border-slate-800 rounded-3xl p-10 text-center text-slate-500 text-sm">Выберите предмет, тему, откройте группу паролем и выберите себя — для самооценки подставится ваш профиль, для взаимооценки — назначенная пара.</div>
		</div>
	</div>
</template>
