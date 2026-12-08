import { ref, reactive } from 'vue'
import { defineStore } from 'pinia'

const API_BASE_URL = 'http://localhost:3001'
const CONFIG_ID = '1'
const ADMIN_SESSION_KEY = 'eval_admin_session_active_v1'

const readAdminSession = () => {
	try {
		return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true'
	} catch {
		return false
	}
}

const writeAdminSession = (active) => {
	try {
		if (active) {
			sessionStorage.setItem(ADMIN_SESSION_KEY, 'true')
		} else {
			sessionStorage.removeItem(ADMIN_SESSION_KEY)
		}
	} catch {
		// игнорируем ошибки доступа к sessionStorage
	}
}

export const useEvalStore = defineStore('eval', () => {
	const isLoading = ref(false)
	const isSaving = ref(false)
	const isSubmitting = ref(false)
	const configLoaded = ref(false)
	const fatalError = ref('')
	const isAdminMode = ref(readAdminSession())

	const config = reactive({
		id: CONFIG_ID,
		adminPin: '1234',
		groups: [],
		groupPins: {},
		students: [],
		subjects: [],
		topics: [],
		pairings: {},
	})

	const evaluations = ref([])
	const submittedLocks = ref({})

	const buildLockKey = (topicId, group, studentId, modeType) => `${String(topicId)}::${String(group || '')}::${String(studentId)}::${String(modeType || 'peer')}`

	const rebuildLocksFromEvaluations = (evalList) => {
		const next = {}
		const list = Array.isArray(evalList) ? evalList : []
		for (const ev of list) {
			if (!ev || ev.topicId == null || ev.evaluatorId == null) continue
			const modeType = ev.type === 'self' ? 'self' : 'peer'
			next[buildLockKey(ev.topicId, ev.evaluatorGroup || '', ev.evaluatorId, modeType)] = true
			if (ev.evaluatorGroup) {
				next[buildLockKey(ev.topicId, '', ev.evaluatorId, modeType)] = true
			}
		}
		submittedLocks.value = next
	}

	const setAdminMode = (enabled) => {
		const next = Boolean(enabled)
		isAdminMode.value = next
		writeAdminSession(next)
	}

	const verifyAdminPin = (pin) => {
		const rawInput = pin && typeof pin === 'object' && 'value' in pin ? pin.value : pin
		const expected = String(config.adminPin ?? '1234').trim()
		const actual = String(rawInput ?? '').trim()
		const ok = actual.length > 0 && actual === expected
		isAdminMode.value = ok
		writeAdminSession(ok)
		return ok
	}

	const logoutAdmin = () => {
		isAdminMode.value = false
		writeAdminSession(false)
	}

	const applyConfigData = (data) => {
		const item = Array.isArray(data) ? data[0] || {} : data || {}
		config.id = String(item.id ?? CONFIG_ID)
		config.adminPin = String(item.adminPin ?? item.pin ?? item.password ?? '1234').trim() || '1234'
		config.groups = Array.isArray(item.groups) ? [...item.groups] : []
		config.groupPins = item.groupPins && typeof item.groupPins === 'object' ? { ...item.groupPins } : {}
		config.students = Array.isArray(item.students) ? item.students.map((s) => ({ ...s })) : []
		config.subjects = Array.isArray(item.subjects) ? item.subjects.map((s) => ({ ...s })) : []
		config.topics = Array.isArray(item.topics)
			? item.topics.map((t) => ({
					...t,
					mode: t.mode === 'self' ? 'self' : 'peer',
					criteria: Array.isArray(t.criteria) ? t.criteria.map((c) => ({ ...c })) : [],
				}))
			: []
		config.pairings = item.pairings && typeof item.pairings === 'object' ? JSON.parse(JSON.stringify(item.pairings)) : {}
	}

	const fetchEvaluations = async () => {
		const res = await fetch(`${API_BASE_URL}/evaluations`)
		if (!res.ok) {
			throw new Error(`Не удалось загрузить оценки (${res.status})`)
		}
		const data = await res.json()
		const list = Array.isArray(data) ? data : []
		evaluations.value = list
		rebuildLocksFromEvaluations(list)
	}

	const fetchAll = async ({ force = false } = {}) => {
		if (!force && configLoaded.value) return

		isLoading.value = true
		fatalError.value = ''
		try {
			const cfgRes = await fetch(`${API_BASE_URL}/admin_config/${CONFIG_ID}`)
			if (!cfgRes.ok) {
				throw new Error(`Не удалось загрузить конфигурацию (${cfgRes.status})`)
			}
			const cfgData = await cfgRes.json()
			applyConfigData(cfgData)
			configLoaded.value = true

			await fetchEvaluations().catch(() => {
				evaluations.value = []
				submittedLocks.value = {}
			})
		} catch (err) {
			fatalError.value = err?.message || 'Ошибка соединения с сервером'
		} finally {
			isLoading.value = false
		}
	}

	const saveConfig = async (payload) => {
		isSaving.value = true
		try {
			const res = await fetch(`${API_BASE_URL}/admin_config/${CONFIG_ID}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			})
			if (!res.ok) {
				throw new Error(`Не удалось сохранить настройки (${res.status})`)
			}
			applyConfigData(payload)
			configLoaded.value = true
		} finally {
			isSaving.value = false
		}
	}

	const submitEvaluation = async (payload) => {
		isSubmitting.value = true
		try {
			const res = await fetch(`${API_BASE_URL}/evaluations`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			})
			if (!res.ok) {
				throw new Error(`Ошибка при отправке оценки (${res.status})`)
			}

			const created = await res.json().catch(() => payload)
			const nextEvaluations = [...evaluations.value, created]
			evaluations.value = nextEvaluations
			rebuildLocksFromEvaluations(nextEvaluations)
			return created
		} finally {
			isSubmitting.value = false
		}
	}

	const updateEvaluation = async (id, payload) => {
		isSubmitting.value = true
		try {
			const res = await fetch(`${API_BASE_URL}/evaluations/${encodeURIComponent(String(id))}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload),
			})
			if (!res.ok) {
				throw new Error(`Не удалось обновить оценку (${res.status})`)
			}
			const updated = await res.json().catch(() => payload)
			const nextEvaluations = evaluations.value.map((ev) => (String(ev.id) === String(id) ? { ...ev, ...updated } : ev))
			evaluations.value = nextEvaluations
			rebuildLocksFromEvaluations(nextEvaluations)
			return updated
		} finally {
			isSubmitting.value = false
		}
	}

	const deleteEvaluation = async (id) => {
		const res = await fetch(`${API_BASE_URL}/evaluations/${encodeURIComponent(String(id))}`, {
			method: 'DELETE',
		})
		if (!res.ok) {
			throw new Error(`Не удалось удалить оценку (${res.status})`)
		}
		const nextEvaluations = evaluations.value.filter((ev) => String(ev.id) !== String(id))
		evaluations.value = nextEvaluations
		rebuildLocksFromEvaluations(nextEvaluations)
	}

	const getGroupTopicPairs = (topicId, group) => {
		if (!topicId || !group) return []
		const bucket = config.pairings?.[String(topicId)]?.[group]
		return Array.isArray(bucket?.pairs) ? bucket.pairs : []
	}

	const hasSubmittedMode = (topicId, group, studentId, modeType) => {
		if (!topicId || !studentId) return false
		const targetMode = modeType === 'self' ? 'self' : 'peer'
		const specificKey = buildLockKey(topicId, group, studentId, targetMode)
		const fallbackKey = buildLockKey(topicId, '', studentId, targetMode)

		if (submittedLocks.value[specificKey] || (!group && submittedLocks.value[fallbackKey])) {
			return true
		}

		return evaluations.value.some((ev) => {
			const sameTopic = String(ev.topicId) === String(topicId)
			const sameEvaluator = String(ev.evaluatorId) === String(studentId)
			const sameGroup = !group || !ev.evaluatorGroup || ev.evaluatorGroup === group
			const evType = ev.type === 'self' ? 'self' : 'peer'
			return sameTopic && sameEvaluator && sameGroup && evType === targetMode
		})
	}

	return {
		isLoading,
		isSaving,
		isSubmitting,
		configLoaded,
		fatalError,
		isAdminMode,
		config,
		evaluations,
		submittedLocks,
		setAdminMode,
		verifyAdminPin,
		logoutAdmin,
		fetchAll,
		fetchEvaluations,
		saveConfig,
		submitEvaluation,
		updateEvaluation,
		deleteEvaluation,
		getGroupTopicPairs,
		hasSubmittedMode,
	}
})
