<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const router = useRouter()
const evalStore = useEvalStore()
const { isLoading, isSaving, fatalError, config } = storeToRefs(evalStore)

// Активная вкладка панели администратора
const activeTab = ref('groups') // 'groups' | 'students' | 'subjects' | 'pairings'

// Локальная черновая копия конфигурации для редактирования в админке
const draft = reactive({
	adminPin: '1234',
	groups: [],
	groupPins: {},
	students: [],
	subjects: [],
	topics: [],
	pairings: {},
})

const saveStatus = ref('')
const saveStatusType = ref('success')
const criterionError = ref('')

// Поля добавления сущностей
const newGroupName = ref('')
const newGroupPin = ref('1234')

const selectedGroupForStudents = ref('')
const newStudentName = ref('')
const bulkStudentsText = ref('')

const newSubjectTitle = ref('')

const selectedSubjectId = ref('')
const newTopicTitle = ref('')
const newTopicMode = ref('peer')

const selectedTopicId = ref('')
const newCriterionTitle = ref('')
const newDescriptorText = ref('')
const newDescriptorPoints = ref(1)

const draftDescriptorInputs = reactive({})

// Импорт критериев в текстовом формате (Вариант 2)
const showTextImport = ref(false)
const importText = ref('')
const importMode = ref('append') // 'append' | 'replace'
const importError = ref('')

const SAMPLE_CRITERIA_TEXT = `К: Полнота раскрытия темы
- Раскрыты ключевые понятия и определения | 2
- Приведены корректные примеры из практики | 3

К: Аргументация и структура ответа
- Выводы логически связаны с аргументами | 2
- Учтены возможные ограничения или риски | 2`

// Состояние блока жеребьёвки (рандом пар + grid «кого нет»)
const pairingTopicId = ref('')
const pairingGroup = ref('')
const absentStudentIds = ref([])
const pairingNotice = ref('')
const copySuccess = ref(false)

const getDraftDescInput = (critId) => {
	const key = String(critId)
	if (!draftDescriptorInputs[key]) {
		draftDescriptorInputs[key] = { text: '', points: 1 }
	}
	return draftDescriptorInputs[key]
}

const normalizeDescriptors = (crit) => {
	const fallbackPoints = Math.max(1, Number(crit?.points) || 1)

	if (Array.isArray(crit?.descriptors) && crit.descriptors.length) {
		return crit.descriptors.map((d, idx) => ({
			id: d?.id || `desc_${idx}_${Math.random().toString(36).slice(2, 5)}`,
			text: String(d?.text ?? d ?? ''),
			points: Math.max(1, Number(d?.points) || (idx === 0 ? fallbackPoints : 1)),
		}))
	}

	if (typeof crit?.description === 'string' && crit.description.trim()) {
		return [
			{
				id: `desc_legacy_${Math.random().toString(36).slice(2, 5)}`,
				text: crit.description.trim(),
				points: fallbackPoints,
			},
		]
	}

	return [
		{
			id: `desc_default_${Math.random().toString(36).slice(2, 5)}`,
			text: '',
			points: 1,
		},
	]
}

const getCriterionTotalPoints = (crit) => {
	const list = Array.isArray(crit?.descriptors) ? crit.descriptors : []
	return list.reduce((sum, d) => sum + Math.max(1, Number(d?.points) || 0), 0)
}

const getTopicTotalPoints = (topic) => {
	const list = Array.isArray(topic?.criteria) ? topic.criteria : []
	return list.reduce((sum, c) => sum + getCriterionTotalPoints(c), 0)
}

const normalizeCriteria = (criteria) => {
	if (!Array.isArray(criteria)) return []
	return criteria.map((c, idx) => ({
		id: c?.id || `crit_${idx}_${Math.random().toString(36).slice(2, 5)}`,
		title: String(c?.title ?? ''),
		descriptors: normalizeDescriptors(c),
	}))
}

const syncDraftFromStore = () => {
	draft.adminPin = config.value.adminPin || '1234'
	draft.groups = [...(config.value.groups || [])]
	draft.groupPins = { ...(config.value.groupPins || {}) }
	draft.students = (config.value.students || []).map((s) => ({ ...s }))
	draft.subjects = (config.value.subjects || []).map((s) => ({ ...s }))
	draft.topics = (config.value.topics || []).map((t) => ({
		...t,
		mode: t.mode === 'self' ? 'self' : 'peer',
		criteria: normalizeCriteria(t.criteria),
	}))
	draft.pairings = JSON.parse(JSON.stringify(config.value.pairings || {}))

	if (!selectedGroupForStudents.value && draft.groups.length) {
		selectedGroupForStudents.value = draft.groups[0]
	}
	if (!pairingGroup.value && draft.groups.length) {
		pairingGroup.value = draft.groups[0]
	}
	if (!selectedSubjectId.value && draft.subjects.length) {
		selectedSubjectId.value = String(draft.subjects[0].id)
	}
}

onMounted(async () => {
	await evalStore.fetchAll()
	syncDraftFromStore()
})

const handleAdminLogout = async () => {
	evalStore.logoutAdmin()
	await router.push('/admin')
}

const showNotice = (msg, type = 'success') => {
	saveStatus.value = msg
	saveStatusType.value = type
}

const validateBeforeSave = () => {
	for (const topic of draft.topics) {
		for (const crit of topic.criteria || []) {
			const hasTitle = Boolean(String(crit.title || '').trim())
			const validDescriptors = (crit.descriptors || []).filter(
				(d) => String(d.text || '').trim() && Number(d.points) >= 1,
			)

			if (!hasTitle || validDescriptors.length === 0) {
				activeTab.value = 'subjects'
				selectedSubjectId.value = String(topic.subjectId)
				selectedTopicId.value = String(topic.id)
				return `В теме «${topic.title || 'Без названия'}» у критерия обязательны название и хотя бы один дескриптор с текстом и баллом (от 1).`
			}
		}
	}
	return ''
}

const persistDraftToStore = async (successMsg = 'Изменения сохранены.') => {
	const validationError = validateBeforeSave()
	if (validationError) {
		showNotice(validationError, 'error')
		return
	}

	const payload = {
		id: config.value.id || '1',
		adminPin: String(draft.adminPin || '1234').trim() || '1234',
		groups: [...draft.groups],
		groupPins: { ...draft.groupPins },
		students: draft.students.map((s) => ({ ...s })),
		subjects: draft.subjects.map((s) => ({ ...s })),
		topics: draft.topics.map((t) => ({
			...t,
			mode: t.mode === 'self' ? 'self' : 'peer',
			criteria: (t.criteria || []).map((c) => {
				const cleanDescriptors = (c.descriptors || [])
					.map((d, idx) => ({
						id: d.id || `desc_${idx}`,
						text: String(d.text || '').trim(),
						points: Math.max(1, Number(d.points) || 1),
					}))
					.filter((d) => d.text)

				const totalPoints = cleanDescriptors.reduce((sum, d) => sum + d.points, 0)

				return {
					id: c.id,
					title: String(c.title || '').trim(),
					points: totalPoints,
					descriptors: cleanDescriptors,
					description: cleanDescriptors.map((d) => `${d.text} (${d.points} б.)`).join('; '),
				}
			}),
		})),
		pairings: JSON.parse(JSON.stringify(draft.pairings || {})),
	}

	try {
		await evalStore.saveConfig(payload)
		syncDraftFromStore()
		showNotice(successMsg, 'success')
	} catch (err) {
		showNotice(err?.message || 'Не удалось сохранить конфигурацию', 'error')
	}
}

const reloadFromServer = async () => {
	try {
		await evalStore.fetchAll({ force: true })
		syncDraftFromStore()
		criterionError.value = ''
		importError.value = ''
		showNotice('Данные обновлены.', 'success')
	} catch (err) {
		showNotice(err?.message || 'Ошибка при обновлении данных', 'error')
	}
}

// --- Группы и пароли групп + переименование группы ---
const addGroup = () => {
	const name = newGroupName.value.trim()
	if (!name || draft.groups.includes(name)) return
	draft.groups.push(name)
	draft.groupPins[name] = newGroupPin.value.trim() || '1234'
	if (!selectedGroupForStudents.value) selectedGroupForStudents.value = name
	if (!pairingGroup.value) pairingGroup.value = name
	newGroupName.value = ''
	newGroupPin.value = '1234'
}

const renameGroup = (oldName, rawNewName) => {
	const nextName = String(rawNewName || '').trim()
	if (!nextName || nextName === oldName || draft.groups.includes(nextName)) return

	const idx = draft.groups.indexOf(oldName)
	if (idx !== -1) {
		draft.groups[idx] = nextName
	}

	const prevPin = draft.groupPins[oldName] ?? '1234'
	delete draft.groupPins[oldName]
	draft.groupPins[nextName] = prevPin

	draft.students.forEach((st) => {
		if (st.group === oldName) {
			st.group = nextName
		}
	})

	Object.keys(draft.pairings).forEach((tId) => {
		if (draft.pairings[tId]?.[oldName]) {
			draft.pairings[tId][nextName] = draft.pairings[tId][oldName]
			delete draft.pairings[tId][oldName]
		}
	})

	if (selectedGroupForStudents.value === oldName) {
		selectedGroupForStudents.value = nextName
	}
	if (pairingGroup.value === oldName) {
		pairingGroup.value = nextName
	}
}

const removeGroup = (grp) => {
	if (!window.confirm(`Удалить группу «${grp}» и её студентов?`)) return
	draft.groups = draft.groups.filter((g) => g !== grp)
	delete draft.groupPins[grp]
	draft.students = draft.students.filter((s) => s.group !== grp)
	Object.keys(draft.pairings).forEach((tId) => {
		if (draft.pairings[tId]?.[grp]) {
			delete draft.pairings[tId][grp]
		}
	})
	if (selectedGroupForStudents.value === grp) {
		selectedGroupForStudents.value = draft.groups[0] || ''
	}
	if (pairingGroup.value === grp) {
		pairingGroup.value = draft.groups[0] || ''
	}
}

// --- Студенты ---
const studentsInGroup = computed(() => draft.students.filter((s) => s.group === selectedGroupForStudents.value))

const addStudent = () => {
	const name = newStudentName.value.trim()
	if (!name || !selectedGroupForStudents.value) return
	draft.students.push({
		id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
		name,
		group: selectedGroupForStudents.value,
	})
	newStudentName.value = ''
}

const addBulkStudents = () => {
	if (!selectedGroupForStudents.value || !bulkStudentsText.value.trim()) return
	const lines = bulkStudentsText.value
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)

	lines.forEach((name, idx) => {
		draft.students.push({
			id: `st_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
			name,
			group: selectedGroupForStudents.value,
		})
	})
	bulkStudentsText.value = ''
}

const removeStudent = (id) => {
	draft.students = draft.students.filter((s) => String(s.id) !== String(id))
	absentStudentIds.value = absentStudentIds.value.filter((aId) => String(aId) !== String(id))
}

// --- Предметы ---
const selectSubject = (subjId) => {
	selectedSubjectId.value = String(subjId)
	selectedTopicId.value = ''
	criterionError.value = ''
	importError.value = ''
}

const addSubject = () => {
	const title = newSubjectTitle.value.trim()
	if (!title) return
	const id = `subj_${Date.now()}`
	draft.subjects.push({ id, title })
	selectedSubjectId.value = id
	selectedTopicId.value = ''
	newSubjectTitle.value = ''
}

const removeSubject = (subjId) => {
	if (!window.confirm('Удалить предмет и все его темы?')) return
	const removedTopicIds = draft.topics.filter((t) => String(t.subjectId) === String(subjId)).map((t) => String(t.id))

	draft.subjects = draft.subjects.filter((s) => String(s.id) !== String(subjId))
	draft.topics = draft.topics.filter((t) => String(t.subjectId) !== String(subjId))
	removedTopicIds.forEach((tId) => {
		delete draft.pairings[tId]
	})

	if (String(selectedSubjectId.value) === String(subjId)) {
		selectedSubjectId.value = draft.subjects[0] ? String(draft.subjects[0].id) : ''
		selectedTopicId.value = ''
	}
}

// --- Темы и режимы ---
const topicsForSelectedSubject = computed(() => draft.topics.filter((t) => String(t.subjectId) === String(selectedSubjectId.value)))

const addTopic = () => {
	const title = newTopicTitle.value.trim()
	if (!title || !selectedSubjectId.value) return
	const id = `topic_${Date.now()}`
	draft.topics.push({
		id,
		subjectId: selectedSubjectId.value,
		title,
		mode: newTopicMode.value === 'self' ? 'self' : 'peer',
		criteria: [],
	})
	selectedTopicId.value = id
	if (!pairingTopicId.value && newTopicMode.value === 'peer') {
		pairingTopicId.value = id
	}
	newTopicTitle.value = ''
}

const removeTopic = (topicId) => {
	if (!window.confirm('Удалить тему и её критерии?')) return
	draft.topics = draft.topics.filter((t) => String(t.id) !== String(topicId))
	delete draft.pairings[String(topicId)]
	if (String(selectedTopicId.value) === String(topicId)) {
		selectedTopicId.value = ''
	}
	if (String(pairingTopicId.value) === String(topicId)) {
		pairingTopicId.value = ''
	}
}

// --- Критерии и дескрипторы темы (баллы только у дескрипторов -> сумма за критерий) ---
const currentTopic = computed(() => draft.topics.find((t) => String(t.id) === String(selectedTopicId.value)) || null)

const addCriterion = () => {
	criterionError.value = ''
	if (!currentTopic.value) return

	const title = newCriterionTitle.value.trim()
	const descText = newDescriptorText.value.trim()
	const descPoints = Number(newDescriptorPoints.value)

	if (!title) {
		criterionError.value = 'Укажите название критерия — это обязательное поле.'
		return
	}
	if (!descText) {
		criterionError.value = 'Укажите дескриптор — это обязательное поле.'
		return
	}
	if (!descPoints || descPoints < 1) {
		criterionError.value = 'Укажите балл дескриптора (минимум 1) — это обязательное поле.'
		return
	}

	if (!Array.isArray(currentTopic.value.criteria)) {
		currentTopic.value.criteria = []
	}

	currentTopic.value.criteria.push({
		id: `crit_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
		title,
		descriptors: [
			{
				id: `desc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
				text: descText,
				points: Math.max(1, Math.round(descPoints)),
			},
		],
	})

	newCriterionTitle.value = ''
	newDescriptorText.value = ''
	newDescriptorPoints.value = 1
}

const removeCriterion = (critId) => {
	if (!currentTopic.value) return
	currentTopic.value.criteria = currentTopic.value.criteria.filter((c) => String(c.id) !== String(critId))
	delete draftDescriptorInputs[String(critId)]
	criterionError.value = ''
}

const addDescriptorToCriterion = (crit) => {
	criterionError.value = ''
	const critKey = String(crit.id)
	const inputObj = getDraftDescInput(critKey)
	const text = String(inputObj.text || '').trim()
	const points = Number(inputObj.points)

	if (!text) {
		criterionError.value = 'Введите текст дескриптора — это обязательное поле.'
		return
	}
	if (!points || points < 1) {
		criterionError.value = 'Укажите балл дескриптора (минимум 1) — это обязательное поле.'
		return
	}

	if (!Array.isArray(crit.descriptors)) {
		crit.descriptors = []
	}

	crit.descriptors.push({
		id: `desc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
		text,
		points: Math.max(1, Math.round(points)),
	})

	inputObj.text = ''
	inputObj.points = 1
}

const removeDescriptorFromCriterion = (crit, descId) => {
	criterionError.value = ''
	if (!Array.isArray(crit.descriptors)) return
	if (crit.descriptors.length <= 1) {
		criterionError.value = 'У критерия должен оставаться хотя бы один дескриптор.'
		return
	}
	crit.descriptors = crit.descriptors.filter((d) => String(d.id) !== String(descId))
}

// --- Парсер текстового формата импорта критериев и дескрипторов ---
const parseCriteriaFromText = (rawText) => {
	const lines = String(rawText || '').split(/\r?\n/)
	const parsedCriteria = []
	let activeCrit = null

	lines.forEach((rawLine, lineIdx) => {
		const line = rawLine.trim()
		if (!line) return

		// Строка критерия: начинается с "К:", "Критерий:" или "#"
		const critMatch = line.match(/^(?:К|Критерий)\s*:\s*(.+)$/i) || line.match(/^#{1,3}\s+(.+)$/)
		if (critMatch) {
			const title = critMatch[1].trim()
			if (!title) {
				throw new Error(`Строка ${lineIdx + 1}: пустое название критерия.`)
			}
			activeCrit = {
				id: `crit_imp_${Date.now()}_${lineIdx}_${Math.random().toString(36).slice(2, 5)}`,
				title,
				descriptors: [],
			}
			parsedCriteria.push(activeCrit)
			return
		}

		// Строка дескриптора: начинается с "-" или "*"
		const descMatch = line.match(/^[-*]\s+(.+)$/)
		if (descMatch) {
			if (!activeCrit) {
				throw new Error(`Строка ${lineIdx + 1}: дескриптор указан до строки критерия (К: ...).`)
			}

			const body = descMatch[1].trim()
			// Поддерживаем разделитель баллов "|", ":" или "—" в конце строки, например: "Текст | 2" или "Текст | 2 б."
			const scoreSplit = body.match(/^(.*?)(?:\s*\|\s*|\s+—\s+|\s+–\s+)(\d+)\s*(?:б\.?|балл(?:а|ов)?)?$/i)
			if (!scoreSplit) {
				throw new Error(`Строка ${lineIdx + 1}: укажите балл дескриптора после «|», например: "- Текст дескриптора | 2".`)
			}

			const descText = scoreSplit[1].trim()
			const descPoints = Number(scoreSplit[2])

			if (!descText) {
				throw new Error(`Строка ${lineIdx + 1}: пустой текст дескриптора.`)
			}
			if (!descPoints || descPoints < 1) {
				throw new Error(`Строка ${lineIdx + 1}: балл дескриптора должен быть не меньше 1.`)
			}

			activeCrit.descriptors.push({
				id: `desc_imp_${Date.now()}_${lineIdx}_${Math.random().toString(36).slice(2, 5)}`,
				text: descText,
				points: Math.round(descPoints),
			})
			return
		}

		throw new Error(`Строка ${lineIdx + 1}: нераспознанная строка «${line}». Используйте «К: ...» для критерия и «- ... | баллы» для дескриптора.`)
	})

	if (!parsedCriteria.length) {
		throw new Error('Не найдено ни одного критерия. Начните с «К: Название критерия».')
	}

	for (const crit of parsedCriteria) {
		if (!crit.descriptors.length) {
			throw new Error(`У критерия «${crit.title}» нет ни одного дескриптора.`)
		}
	}

	return parsedCriteria
}

const fillSampleImportText = () => {
	importText.value = SAMPLE_CRITERIA_TEXT
	importError.value = ''
}

const applyTextCriteriaImport = () => {
	importError.value = ''
	criterionError.value = ''
	if (!currentTopic.value) return

	try {
		const imported = parseCriteriaFromText(importText.value)
		if (!Array.isArray(currentTopic.value.criteria)) {
			currentTopic.value.criteria = []
		}

		if (importMode.value === 'replace') {
			currentTopic.value.criteria = imported
		} else {
			currentTopic.value.criteria.push(...imported)
		}

		const addedDescCount = imported.reduce((sum, c) => sum + c.descriptors.length, 0)
		importText.value = ''
		showTextImport.value = false
		showNotice(`Импортировано критериев: ${imported.length} (дескрипторов: ${addedDescCount}). Нажмите «Сохранить всё».`, 'success')
	} catch (err) {
		importError.value = err?.message || 'Ошибка при разборе текста импорта.'
	}
}

// --- Жеребьёвка (рандом пар + grid «кого нет») ---
const peerTopics = computed(() => draft.topics.filter((t) => t.mode !== 'self'))

const pairingTopicObj = computed(() => draft.topics.find((t) => String(t.id) === String(pairingTopicId.value)) || null)

const pairingGroupStudents = computed(() => {
	if (!pairingGroup.value) return []
	return draft.students.filter((s) => s.group === pairingGroup.value)
})

watch(pairingGroup, () => {
	absentStudentIds.value = []
	pairingNotice.value = ''
})

const isStudentAbsent = (studentId) => absentStudentIds.value.some((id) => String(id) === String(studentId))

const toggleAbsentStudent = (studentId) => {
	const idStr = String(studentId)
	if (isStudentAbsent(idStr)) {
		absentStudentIds.value = absentStudentIds.value.filter((id) => String(id) !== idStr)
	} else {
		absentStudentIds.value = [...absentStudentIds.value, idStr]
	}
}

const clearAbsentStudents = () => {
	absentStudentIds.value = []
}

const presentStudents = computed(() => pairingGroupStudents.value.filter((s) => !isStudentAbsent(s.id)))

const activeBucket = computed(() => {
	if (!pairingTopicId.value || !pairingGroup.value) return null
	return draft.pairings?.[String(pairingTopicId.value)]?.[pairingGroup.value] || null
})

const activePairs = computed(() => (Array.isArray(activeBucket.value?.pairs) ? activeBucket.value.pairs : []))

const savedAbsentNames = computed(() => (Array.isArray(activeBucket.value?.absentStudentNames) ? activeBucket.value.absentStudentNames : []))

const generateRandomPairs = () => {
	pairingNotice.value = ''
	if (!pairingTopicId.value || !pairingGroup.value) {
		pairingNotice.value = 'Выберите тему (в режиме взаимооценивания) и группу.'
		return
	}

	const eligibleStudents = presentStudents.value
	if (eligibleStudents.length < 2) {
		pairingNotice.value = 'Для жеребьёвки должно присутствовать минимум 2 студента.'
		return
	}

	// Дерранжмент (перестановка без неподвижных точек — никто не оценивает сам себя)
	const shuffled = [...eligibleStudents]
	let valid = false
	for (let attempt = 0; attempt < 50; attempt++) {
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1))
			;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
		}
		valid = eligibleStudents.every((st, idx) => String(st.id) !== String(shuffled[idx].id))
		if (valid) break
	}

	if (!valid) {
		const first = shuffled.shift()
		shuffled.push(first)
	}

	const pairs = eligibleStudents.map((evaluator, idx) => ({
		evaluatorId: String(evaluator.id),
		evaluatorName: evaluator.name,
		targetId: String(shuffled[idx].id),
		targetName: shuffled[idx].name,
	}))

	const absentNames = pairingGroupStudents.value.filter((s) => isStudentAbsent(s.id)).map((s) => s.name)

	if (!draft.pairings[String(pairingTopicId.value)]) {
		draft.pairings[String(pairingTopicId.value)] = {}
	}
	draft.pairings[String(pairingTopicId.value)][pairingGroup.value] = {
		generatedAt: new Date().toISOString(),
		absentStudentIds: [...absentStudentIds.value],
		absentStudentNames: absentNames,
		pairs,
	}

	pairingNotice.value = absentNames.length
		? `Сгенерировано пар: ${pairs.length} (исключено отсутствующих: ${absentNames.length}). Нажмите «Сохранить всё».`
		: `Сгенерировано пар: ${pairs.length}. Не забудьте нажать «Сохранить всё».`
}

const clearPairsForSelection = () => {
	if (!pairingTopicId.value || !pairingGroup.value) return
	if (draft.pairings?.[String(pairingTopicId.value)]?.[pairingGroup.value]) {
		delete draft.pairings[String(pairingTopicId.value)][pairingGroup.value]
	}
	pairingNotice.value = 'Список пар очищен. Нажмите «Сохранить всё» для применения.'
}

const isPeerSubmitted = (studentId) => evalStore.hasSubmittedMode(pairingTopicId.value, pairingGroup.value, studentId, 'peer')

const isSelfSubmitted = (studentId) => evalStore.hasSubmittedMode(pairingTopicId.value, pairingGroup.value, studentId, 'self')

const copyPairsToClipboard = async () => {
	if (!activePairs.value.length) return
	const topicTitle = pairingTopicObj.value?.title || 'Тема'
	const header = `Жеребьёвка (${pairingGroup.value} · ${topicTitle}):`
	const lines = activePairs.value.map((p, idx) => `${idx + 1}. ${p.evaluatorName} → ${p.targetName}`)
	const extra = savedAbsentNames.value.length ? [`Отсутствовали: ${savedAbsentNames.value.join(', ')}`] : []
	try {
		await navigator.clipboard.writeText([header, ...lines, ...extra].join('\n'))
		copySuccess.value = true
		setTimeout(() => {
			copySuccess.value = false
		}, 2000)
	} catch {
		// игнорируем если буфер обмена недоступен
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
			<span class="text-sm font-medium">Загружаем настройки из хранилища...</span>
		</div>

		<div v-else-if="fatalError" class="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-3xl p-6 text-center">
			<p class="font-bold">Ошибка загрузки конфигурации</p>
			<p class="text-sm text-rose-300/80 mt-1">{{ fatalError }}</p>
		</div>

		<!-- ОСНОВНАЯ ПАНЕЛЬ АДМИНИСТРАТОРА -->
		<div v-else class="space-y-6">
			<header class="flex flex-wrap items-center justify-between gap-4">
				<div>
					<h1 class="text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Управление оцениванием</h1>
					<p class="mt-1 text-sm text-slate-400">Группы, пароли, студенты, предметы, темы, критерии и жеребьёвка</p>
				</div>

				<div class="flex flex-wrap items-center gap-2.5">
					<button type="button" @click="reloadFromServer" :disabled="isLoading || isSaving" class="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer">Обновить</button>

					<button type="button" @click="persistDraftToStore()" :disabled="isSaving" class="px-5 py-2.5 rounded-2xl font-black text-xs text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-50">
						{{ isSaving ? 'Сохранение...' : 'Сохранить всё' }}
					</button>

					<button type="button" @click="handleAdminLogout" class="px-4 py-2.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-300 transition cursor-pointer">Выйти</button>
				</div>
			</header>

			<!-- Навигация по вкладкам с иконками -->
			<nav class="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800">
				<button type="button" @click="activeTab = 'groups'" :class="['px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer inline-flex items-center gap-2', activeTab === 'groups' ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white hover:bg-slate-800/70']">
					<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
					</svg>
					<span>Группы и пароли ({{ draft.groups.length }})</span>
				</button>

				<button type="button" @click="activeTab = 'students'" :class="['px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer inline-flex items-center gap-2', activeTab === 'students' ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white hover:bg-slate-800/70']">
					<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
						<circle cx="9" cy="7" r="4" />
						<path d="M23 21v-2a4 4 0 0 0-3-3.87" />
						<path d="M16 3.13a4 4 0 0 1 0 7.75" />
					</svg>
					<span>Студенты ({{ draft.students.length }})</span>
				</button>

				<button type="button" @click="activeTab = 'subjects'" :class="['px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer inline-flex items-center gap-2', activeTab === 'subjects' ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white hover:bg-slate-800/70']">
					<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
						<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
					</svg>
					<span>Предметы и критерии ({{ draft.subjects.length }})</span>
				</button>

				<button type="button" @click="activeTab = 'pairings'" :class="['px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer inline-flex items-center gap-2', activeTab === 'pairings' ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white hover:bg-slate-800/70']">
					<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<polyline points="16 3 21 3 21 8" />
						<line x1="4" y1="20" x2="21" y2="3" />
						<polyline points="21 16 21 21 16 21" />
						<line x1="15" y1="15" x2="21" y2="21" />
						<line x1="4" y1="4" x2="9" y2="9" />
					</svg>
					<span>Жеребьёвка</span>
				</button>
			</nav>

			<div v-if="saveStatus" :class="['p-4 rounded-2xl border text-sm font-semibold', saveStatusType === 'success' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-300']">
				{{ saveStatus }}
			</div>

			<!-- ВКЛАДКА 1: Пароль админа и Группы -->
			<section v-show="activeTab === 'groups'" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 space-y-5">
				<div class="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800">
					<div>
						<h2 class="text-lg font-extrabold text-white">1. Группы и пароли доступа</h2>
						<p class="text-xs text-slate-400">Можно редактировать название группы, её пароль и общий пароль администратора</p>
					</div>

					<div class="w-full sm:w-64">
						<label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Пароль администратора</label>
						<input v-model="draft.adminPin" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white font-bold focus:border-amber-400 focus:outline-none" />
					</div>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
					<input v-model="newGroupName" placeholder="Название группы (например, ИС-22)" class="sm:col-span-5 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none" />
					<input v-model="newGroupPin" placeholder="Пароль группы (по умолч. 1234)" class="sm:col-span-4 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none" />
					<button type="button" @click="addGroup" class="sm:col-span-3 py-2.5 px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs hover:brightness-105 cursor-pointer">+ Добавить группу</button>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
					<div v-for="grp in draft.groups" :key="grp" class="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2.5">
						<div class="flex items-center justify-between gap-2">
							<input :value="grp" @change="renameGroup(grp, $event.target.value)" type="text" title="Переименовать группу" class="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-1.5 text-sm font-extrabold text-white focus:outline-none" />
							<button type="button" @click="removeGroup(grp)" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold hover:bg-rose-500/25 cursor-pointer shrink-0">Удалить</button>
						</div>

						<div class="flex items-center gap-2">
							<span class="text-[11px] text-slate-400 shrink-0">Пароль группы:</span>
							<input v-model="draft.groupPins[grp]" type="text" class="w-full bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-lg px-2.5 py-1 text-xs text-amber-300 font-bold focus:outline-none" />
						</div>
					</div>
				</div>
			</section>

			<!-- ВКЛАДКА 2: Студенты группы -->
			<section v-show="activeTab === 'students'" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 space-y-5">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="text-lg font-extrabold text-white">2. Список студентов</h2>
					<select v-model="selectedGroupForStudents" class="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none">
						<option value="" disabled>-- Выберите группу --</option>
						<option v-for="grp in draft.groups" :key="grp" :value="grp">{{ grp }}</option>
					</select>
				</div>

				<div v-if="selectedGroupForStudents" class="grid grid-cols-1 lg:grid-cols-2 gap-5">
					<div class="space-y-3">
						<div class="flex gap-2">
							<input v-model="newStudentName" @keyup.enter="addStudent" placeholder="ФИО студента..." class="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none" />
							<button type="button" @click="addStudent" class="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer">Добавить</button>
						</div>

						<div>
							<textarea v-model="bulkStudentsText" rows="3" placeholder="Или вставьте список (каждый студент с новой строки)..." class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"></textarea>
							<button type="button" @click="addBulkStudents" class="mt-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 cursor-pointer">Добавить списком</button>
						</div>
					</div>

					<div class="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 overflow-y-auto space-y-2">
						<div v-for="(st, idx) in studentsInGroup" :key="st.id" class="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm">
							<span class="text-xs font-bold text-slate-500 w-6 shrink-0">{{ idx + 1 }}.</span>
							<input v-model.trim="st.name" type="text" placeholder="ФИО студента" class="flex-1 min-w-[140px] bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-2.5 py-1 text-xs font-semibold text-white focus:outline-none" />
							<select v-model="st.group" title="Перевести в другую группу" class="bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-2 py-1 text-xs font-bold text-amber-300 focus:outline-none shrink-0">
								<option v-for="grp in draft.groups" :key="grp" :value="grp">{{ grp }}</option>
							</select>
							<button type="button" @click="removeStudent(st.id)" class="text-xs font-bold text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 px-1.5">Удалить</button>
						</div>
						<div v-if="!studentsInGroup.length" class="text-center py-6 text-xs text-slate-500">В этой группе пока нет студентов.</div>
					</div>
				</div>
			</section>

			<!-- ВКЛАДКА 3: Предметы, темы, критерии и дескрипторы -->
			<section v-show="activeTab === 'subjects'" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 space-y-6">
				<h2 class="text-lg font-extrabold text-white">3. Предметы, темы, критерии и дескрипторы</h2>

				<!-- Предметы -->
				<div class="space-y-3">
					<div class="flex flex-wrap gap-2">
						<input v-model="newSubjectTitle" @keyup.enter="addSubject" placeholder="Название предмета..." class="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none" />
						<button type="button" @click="addSubject" class="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer">+ Предмет</button>
					</div>

					<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
						<div v-for="subj in draft.subjects" :key="subj.id" @click="selectSubject(subj.id)" :class="['p-2.5 rounded-2xl border flex items-center justify-between gap-2 cursor-pointer transition', String(selectedSubjectId) === String(subj.id) ? 'bg-amber-400/15 border-amber-400' : 'bg-slate-950 border-slate-800 hover:border-slate-700']">
							<input v-model.trim="subj.title" @click.stop type="text" placeholder="Название предмета" :class="['flex-1 min-w-0 bg-slate-900/90 border border-slate-700/80 focus:border-amber-400 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none', String(selectedSubjectId) === String(subj.id) ? 'text-amber-300' : 'text-slate-200']" />
							<button type="button" @click.stop="removeSubject(subj.id)" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 text-xs font-black cursor-pointer shrink-0">×</button>
						</div>
					</div>
				</div>

				<!-- Темы выбранного предмета -->
				<div v-if="selectedSubjectId" class="pt-5 border-t border-slate-800 space-y-4">
					<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
						<input v-model="newTopicTitle" @keyup.enter="addTopic" placeholder="Название темы..." class="sm:col-span-6 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none" />
						<select v-model="newTopicMode" class="sm:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none">
							<option value="peer">Взаимооценивание</option>
							<option value="self">Самооценивание</option>
						</select>
						<button type="button" @click="addTopic" class="sm:col-span-3 py-2.5 px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer">+ Добавить тему</button>
					</div>

					<div class="space-y-2">
						<div v-for="topic in topicsForSelectedSubject" :key="topic.id" @click="selectedTopicId = String(topic.id)" :class="['p-3 rounded-2xl border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 cursor-pointer transition', String(selectedTopicId) === String(topic.id) ? 'bg-slate-800/90 border-amber-400/80' : 'bg-slate-950/80 border-slate-800 hover:border-slate-700']">
							<div class="flex-1 min-w-[180px] flex items-center gap-2.5">
								<input v-model.trim="topic.title" @click.stop type="text" placeholder="Название темы" class="flex-1 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-1.5 text-sm font-bold text-white focus:outline-none" />
								<span class="text-xs font-extrabold text-amber-300 shrink-0">
									{{ getTopicTotalPoints(topic) }} б.
								</span>
							</div>

							<div class="flex items-center gap-2 shrink-0" @click.stop>
								<select v-model="topic.mode" class="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none">
									<option value="peer">Взаимооценивание</option>
									<option value="self">Самооценивание</option>
								</select>
								<button
									type="button"
									@click="selectedTopicId = String(topic.id)"
									:class="['px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer', String(selectedTopicId) === String(topic.id) ? 'bg-emerald-400 text-slate-950' : 'bg-green-500/15 text-green-300 hover:bg-green-500/25']"
								>
									Критерии ({{ topic.criteria?.length || 0 }})
								</button>
								<button type="button" @click="removeTopic(topic.id)" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold hover:bg-rose-500/25 cursor-pointer">Удалить</button>
							</div>
						</div>
					</div>
				</div>

				<!-- Критерии и дескрипторы выбранной темы + текстовый импорт -->
				<div v-if="currentTopic" class="pt-5 border-t border-slate-800 space-y-4">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h3 class="text-sm font-extrabold text-amber-300">
								Критерии и дескрипторы темы «{{ currentTopic.title }}» · Максимум: {{ getTopicTotalPoints(currentTopic) }} б.
							</h3>
							<p class="text-[11px] font-semibold text-slate-400">Баллы задаются у дескрипторов и суммируются в критерий</p>
						</div>

						<button
							type="button"
							@click="showTextImport = !showTextImport; importError = ''"
							class="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-xs font-extrabold text-sky-300 transition cursor-pointer"
						>
							{{ showTextImport ? 'Скрыть импорт текстом' : 'Импорт текстом' }}
						</button>
					</div>

					<!-- Панель импорта критериев из текстового формата -->
					<div v-if="showTextImport" class="p-4 rounded-2xl bg-slate-950/90 border border-sky-500/35 space-y-3">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="text-xs font-bold text-slate-200">
								Формат: <code class="text-amber-300">К: Название критерия</code> и строки дескрипторов <code class="text-emerald-300">- Текст | баллы</code>
							</div>
							<button
								type="button"
								@click="fillSampleImportText"
								class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 cursor-pointer"
							>
								Подставить пример
							</button>
						</div>

						<textarea
							v-model="importText"
							rows="6"
							:placeholder="SAMPLE_CRITERIA_TEXT"
							class="w-full bg-slate-900 border border-slate-700 focus:border-sky-400 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none"
						></textarea>

						<p v-if="importError" class="text-xs font-bold text-rose-400">
							{{ importError }}
						</p>

						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="flex items-center gap-2">
								<span class="text-xs font-semibold text-slate-400">Режим:</span>
								<select v-model="importMode" class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-white focus:border-sky-400 focus:outline-none">
									<option value="append">Добавить к существующим</option>
									<option value="replace">Заменить текущие критерии</option>
								</select>
							</div>

							<button
								type="button"
								@click="applyTextCriteriaImport"
								class="px-4 py-2 rounded-xl bg-sky-400 hover:brightness-105 text-slate-950 font-black text-xs cursor-pointer"
							>
								Импортировать критерии
							</button>
						</div>
					</div>

					<!-- Форма добавления нового критерия (баллы у дескриптора) -->
					<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
						<input
							v-model="newCriterionTitle"
							placeholder="Название критерия (обязательно) *"
							class="sm:col-span-5 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
						/>
						<input
							v-model="newDescriptorText"
							placeholder="Первый дескриптор (обязательно) *"
							class="sm:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
						/>
						<input
							v-model.number="newDescriptorPoints"
							type="number"
							min="1"
							placeholder="Баллы *"
							title="Баллы за дескриптор (обязательно, от 1)"
							class="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-amber-300 font-bold focus:border-amber-400 focus:outline-none"
						/>
						<button type="button" @click="addCriterion" class="sm:col-span-2 py-2.5 px-3 rounded-xl bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer">
							+ Критерий
						</button>
					</div>

					<p v-if="criterionError" class="text-xs font-bold text-rose-400">
						{{ criterionError }}
					</p>

					<!-- Список критериев: балл критерия = сумма баллов его дескрипторов -->
					<div class="space-y-3">
						<div v-for="(crit, idx) in currentTopic.criteria" :key="crit.id" class="p-4 rounded-2xl bg-slate-950/85 border border-slate-800 space-y-3">
							<div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
								<div class="flex-1 flex items-center gap-2.5 min-w-[200px]">
									<span class="text-xs font-black text-slate-500 w-5 shrink-0">{{ idx + 1 }}.</span>
									<input
										v-model.trim="crit.title"
										type="text"
										placeholder="Название критерия *"
										class="flex-1 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-1.5 text-xs font-bold text-white focus:outline-none"
									/>
									<span class="px-2.5 py-1 rounded-xl bg-amber-400/15 border border-amber-400/35 text-xs font-extrabold text-amber-300 shrink-0">
										Сумма: {{ getCriterionTotalPoints(crit) }} б.
									</span>
								</div>

								<button type="button" @click="removeCriterion(crit.id)" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold hover:bg-rose-500/25 cursor-pointer shrink-0">
									Удалить
								</button>
							</div>

							<!-- Дескрипторы критерия со своими баллами -->
							<div class="sm:pl-7 space-y-2 pt-2 border-t border-slate-800/80">
								<div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
									Дескрипторы критерия ({{ crit.descriptors?.length || 0 }}) * — каждый со своим баллом
								</div>

								<div v-for="(desc, dIdx) in crit.descriptors" :key="desc.id" class="flex items-center gap-2">
									<span class="text-xs font-bold text-amber-400/90 w-5 shrink-0">{{ dIdx + 1 }})</span>
									<input
										v-model="desc.text"
										type="text"
										placeholder="Текст дескриптора (обязательно) *"
										class="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
									/>
									<div class="flex items-center gap-1 shrink-0">
										<input
											v-model.number="desc.points"
											@change="desc.points = Math.max(1, Number(desc.points) || 1)"
											type="number"
											min="1"
											title="Балл дескриптора *"
											class="w-20 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none"
										/>
										<span class="text-[11px] font-bold text-slate-400">б.</span>
									</div>
									<button
										type="button"
										@click="removeDescriptorFromCriterion(crit, desc.id)"
										:disabled="(crit.descriptors?.length || 0) <= 1"
										class="px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-xs font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
									>
										×
									</button>
								</div>

								<!-- Добавление нового дескриптора с баллом в этот критерий -->
								<div class="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
									<input
										v-model="getDraftDescInput(crit.id).text"
										@keyup.enter="addDescriptorToCriterion(crit)"
										type="text"
										placeholder="Новый дескриптор (обязательно) *"
										class="flex-1 min-w-[180px] bg-slate-900/70 border border-slate-800 focus:border-emerald-400 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
									/>
									<div class="flex items-center gap-1 shrink-0">
										<input
											v-model.number="getDraftDescInput(crit.id).points"
											type="number"
											min="1"
											placeholder="Баллы"
											class="w-20 bg-slate-900/70 border border-slate-800 focus:border-emerald-400 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none"
										/>
										<span class="text-[11px] font-bold text-slate-400">б.</span>
									</div>
									<button
										type="button"
										@click="addDescriptorToCriterion(crit)"
										class="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-xs font-bold cursor-pointer shrink-0"
									>
										+ Дескриптор
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
			</section>

			<!-- ВКЛАДКА 4: Жеребьёвка (рандом пар + grid «кого нет») -->
			<section v-show="activeTab === 'pairings'" class="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 space-y-5">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 class="text-lg font-extrabold text-white">4. Жеребьёвка (рандом пар)</h2>
						<p class="text-xs text-slate-400">Отметьте отсутствующих студентов в сетке и сгенерируйте пары среди присутствующих</p>
					</div>

					<button v-if="activePairs.length" type="button" @click="copyPairsToClipboard" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer">
						{{ copySuccess ? 'Скопировано!' : 'Скопировать список пар' }}
					</button>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
					<div class="sm:col-span-5">
						<label class="block text-xs font-semibold text-slate-400 mb-1">Тема (взаимооценивание)</label>
						<select v-model="pairingTopicId" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none">
							<option value="" disabled>-- Выберите тему --</option>
							<option v-for="t in peerTopics" :key="t.id" :value="String(t.id)">{{ t.title }}</option>
						</select>
					</div>

					<div class="sm:col-span-3">
						<label class="block text-xs font-semibold text-slate-400 mb-1">Группа</label>
						<select v-model="pairingGroup" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none">
							<option value="" disabled>-- Группа --</option>
							<option v-for="grp in draft.groups" :key="grp" :value="grp">{{ grp }}</option>
						</select>
					</div>

					<div class="sm:col-span-4 flex gap-2">
						<button type="button" @click="generateRandomPairs" :disabled="presentStudents.length < 2" class="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-40">
							Сгенерировать пары ({{ presentStudents.length }})
						</button>
						<button v-if="activePairs.length" type="button" @click="clearPairsForSelection" class="py-2.5 px-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 font-bold text-xs cursor-pointer">Сбросить</button>
					</div>
				</div>

				<!-- Блок отметки «Кого нет» на Grid -->
				<div v-if="pairingGroup && pairingGroupStudents.length" class="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="text-xs font-extrabold uppercase tracking-wider text-slate-300">
							Кого нет в группе {{ pairingGroup }}
							<span class="ml-1.5 text-rose-400">({{ absentStudentIds.length }} отм.)</span>
							<span class="ml-2 text-emerald-400">· Участвуют: {{ presentStudents.length }} из {{ pairingGroupStudents.length }}</span>
						</div>

						<button v-if="absentStudentIds.length" type="button" @click="clearAbsentStudents" class="text-xs font-bold text-amber-300 hover:text-amber-200 cursor-pointer">Снять отметки отсутствия</button>
					</div>

					<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
						<button v-for="st in pairingGroupStudents" :key="st.id" type="button" @click="toggleAbsentStudent(st.id)" :class="['w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-between gap-2 text-left', isStudentAbsent(st.id) ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:border-amber-400/60']">
							<span :class="['truncate', isStudentAbsent(st.id) ? 'line-through opacity-85' : '']">{{ st.name }}</span>
							<span :class="['text-[10px] uppercase tracking-wider font-black px-2 py-0.5 rounded-md shrink-0', isStudentAbsent(st.id) ? 'bg-rose-500/30 text-rose-200' : 'bg-emerald-500/15 text-emerald-300']">
								{{ isStudentAbsent(st.id) ? 'Нет' : 'На месте' }}
							</span>
						</button>
					</div>
				</div>

				<p v-if="pairingNotice" class="text-xs font-semibold text-amber-300">{{ pairingNotice }}</p>

				<div v-if="savedAbsentNames.length" class="p-3 rounded-2xl bg-rose-950/30 border border-rose-500/30 text-xs text-rose-200"><span class="font-bold">Отсутствовали при генерации:</span> {{ savedAbsentNames.join(', ') }}</div>

				<div v-if="activePairs.length" class="space-y-2">
					<div v-for="(pair, idx) in activePairs" :key="pair.evaluatorId" class="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-sm">
						<div class="font-bold text-white">
							<span class="text-slate-500 mr-2">{{ idx + 1 }}.</span>
							<span>{{ pair.evaluatorName }}</span>
							<span class="mx-2 text-amber-400">→</span>
							<span class="text-emerald-300">{{ pair.targetName }}</span>
						</div>

						<div class="flex items-center gap-2 text-xs font-bold">
							<span :class="['px-2.5 py-1 rounded-full border', isSelfSubmitted(pair.evaluatorId) ? 'bg-sky-500/15 border-sky-400/30 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-500']">
								{{ isSelfSubmitted(pair.evaluatorId) ? 'Самооценка: сдана' : 'Самооценка: нет' }}
							</span>
							<span :class="['px-2.5 py-1 rounded-full border', isPeerSubmitted(pair.evaluatorId) ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300' : 'bg-rose-500/15 border-rose-400/30 text-rose-300']">
								{{ isPeerSubmitted(pair.evaluatorId) ? 'Взаимооценка: сдана' : 'Взаимооценка: ждём' }}
							</span>
						</div>
					</div>
				</div>
			</section>
		</div>
	</div>
</template>
