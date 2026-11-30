<script>
import AppHeader from '../../components/AppHeader.vue'
import { HomeFilled, Tools, Coin } from '@element-plus/icons-vue'

/**
 * F5 个人中心外壳（嵌套路由 · 尹佳怡分支融合版）
 *
 * 融合改动（组长交接书六件事）：
 *  - 任务6 去双头：原顶部「张三」个人信息卡移除，统一用全站 AppHeader（登录人姓名经 Pinia 显示）
 *  - 任务5 API 风格：script setup → 选项式 API（课程 T1 口径）
 *  - 保留她的横向菜单卡 + 子页切换过渡动画（fade）
 */
export default {
  name: 'CenterLayout',
  components: { AppHeader, HomeFilled, Tools, Coin },
  computed: {
    // 菜单高亮跟随当前嵌套子路由（router 模式）
    activePath() {
      return this.$route.path
    }
  }
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <div class="center-container">
      <!-- 模块导航（我的寝室 / 我的报修），router 模式直接驱动嵌套路由 -->
      <el-card class="menu-card" shadow="never">
        <el-menu mode="horizontal" router :default-active="activePath" class="custom-menu">
          <el-menu-item index="/center/my-room">
            <el-icon><HomeFilled /></el-icon>我的寝室
          </el-menu-item>
          <el-menu-item index="/center/my-repairs">
            <el-icon><Tools /></el-icon>我的报修
          </el-menu-item>
          <el-menu-item index="/center/my-fees">
            <el-icon><Coin /></el-icon>我的水电费
          </el-menu-item>
        </el-menu>
      </el-card>

      <!-- 子页面内容容器（嵌套路由出口 + 过渡动画） -->
      <div class="content-area">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page {
  min-height: 100%;
  background: #f5f8fc;
  display: flex;
  flex-direction: column;
}

.center-container {
  flex: 1;
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  padding: 20px 24px 32px;
}

/* 菜单卡片 */
.menu-card {
  border-radius: 12px;
  margin-bottom: 16px;
  border: 1px solid #e6edf5;
}

.custom-menu {
  border-bottom: none; /* 去掉菜单自带的下划线 */
}

:deep(.el-menu-item) {
  font-size: 15px;
  font-weight: 500;
}

/* 内容区域 */
.content-area {
  background: #fff;
  padding: 24px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}

/* 路由切换的淡入淡出动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
