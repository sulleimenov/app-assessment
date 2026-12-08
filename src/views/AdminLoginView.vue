<script setup>
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useEvalStore } from '@/stores/evalStore'

const router = useRouter()
const route = useRoute()
const evalStore = useEvalStore()
const { isAdminMode, fatalError } = storeToRefs(evalStore)

const password = ref('')
const errorMsg = ref('')
const isChecking = ref(false)

const getRedirectTarget = () => (typeof route.query.redirect === 'string' && route.query.redirect ? route.query.redirect : '/admin/dashboard')

onMounted(async () => {
	if (isAdminMode.value) {
		await router.replace(getRedirectTarget())
	}
})

const handleLogin = async () => {
	isChecking.value = true
	errorMsg.value = ''

	try {
		await evalStore.fetchAll({ force: true })

		if (fatalError.value) {
			errorMsg.value = `Нет соединения с API: ${fatalError.value}`
			return
		}

		const ok = evalStore.verifyAdminPin(password.value)
		if (ok) {
			password.value = ''
			await router.push(getRedirectTarget())
		} else {
			errorMsg.value = 'Неверный пароль. Попробуйте ещё раз.'
		}
	} catch (err) {
		errorMsg.value = err?.message || 'Ошибка при проверке пароля.'
	} finally {
		isChecking.value = false
	}
}
</script>

<template>
	<div class="max-w-6xl mx-auto px-4 sm:px-6 py-8">
		<div class="max-w-md mx-auto">
			<div class="bg-slate-900/95 border border-slate-800 rounded-3xl p-7 sm:p-8 shadow-xl shadow-black/30">
				<div class="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-5">
					<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
						<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
						<path d="M7 11V7a5 5 0 0 1 10 0v4" />
					</svg>
				</div>

				<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-400/30 mb-2"> Сессия в рамках вкладки </span>

				<h1 class="text-2xl sm:text-3xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 bg-clip-text text-transparent">Вход в админку</h1>
				<p class="mt-1.5 text-sm text-slate-400">Введите пароль администратора. Вход сохраняется при обновлении страницы, пока открыта вкладка</p>

				<form @submit.prevent="handleLogin" class="mt-6 space-y-4">
					<div>
						<label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2"> Пароль администратора </label>
						<input v-model="password" @input="errorMsg = ''" type="password" required autofocus autocomplete="off" placeholder="Введите пароль..." class="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-2xl px-4 py-3 text-sm font-medium text-white placeholder-slate-500 focus:outline-none transition" />
					</div>

					<div v-if="errorMsg" class="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center gap-2">
						<svg class="w-4 h-4 shrink-0 text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
							<circle cx="12" cy="12" r="10" />
							<line x1="12" y1="8" x2="12" y2="12" />
							<line x1="12" y1="16" x2="12.01" y2="16" />
						</svg>
						<span>{{ errorMsg }}</span>
					</div>

					<button type="submit" :disabled="isChecking" class="w-full py-3.5 px-5 rounded-2xl font-black text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-50">
						{{ isChecking ? 'Проверяем пароль...' : 'Войти в панель' }}
					</button>
				</form>
			</div>
		</div>
	</div>
</template>
