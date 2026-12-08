<script setup>
import Header from '@/components/Header.vue'
import Footer from './components/Footer.vue';
</script>

<template>
	<div class="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
		<!-- Верхняя панель навигации -->
		<Header />

		<!-- Основной контент страниц -->
		<main class="flex-1">
			<RouterView />
		</main>

		<Footer />
	</div>
</template>
