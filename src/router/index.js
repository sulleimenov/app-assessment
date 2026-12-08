import { createRouter, createWebHistory } from 'vue-router'
import EvaluateView from '../views/EvaluateView.vue'
import AdminLoginView from '../views/AdminLoginView.vue'
import AdminView from '../views/AdminView.vue'
import ResultsView from '../views/ResultsView.vue'
import EditEvaluationView from '../views/EditEvaluationView.vue'
import { useEvalStore } from '../stores/evalStore'

const router = createRouter({
	history: createWebHistory(),
	routes: [
		{
			path: '/',
			name: 'evaluate',
			component: EvaluateView,
		},
		{
			path: '/admin',
			name: 'admin',
			component: AdminLoginView,
		},
		{
			path: '/results',
			name: 'result',
			component: ResultsView,
		},
		{
			path: '/admin/dashboard',
			name: 'dashboard',
			component: AdminView,
			meta: { requiresAdmin: true },
		},
		{
			path: '/edit',
			name: 'edit-evaluation',
			component: EditEvaluationView,
		},
	],
})

router.beforeEach(async (to) => {
	if (!to.meta?.requiresAdmin) return true

	const evalStore = useEvalStore()
	if (!evalStore.configLoaded) {
		await evalStore.fetchAll()
	}

	if (!evalStore.isAdminMode) {
		return {
			name: 'admin',
			query: { redirect: to.fullPath },
		}
	}

	return true
})

export default router
