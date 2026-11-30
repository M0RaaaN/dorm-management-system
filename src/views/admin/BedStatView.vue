<script>
import AppHeader from '../../components/AppHeader.vue'
import { getBuildings, getRooms } from '../../api/dorm'

/**
 * E6 空床位统计面板（PC 网页版 · 组长模块）
 *
 * 演进说明：初版按组员构建产物（BedStat）的 Vant 移动端设计实现（手机壳容器）；
 * 应组长要求改为 PC 网页页面，与其他管理页统一 Element Plus 风格：
 *  - 布局：AppHeader 顶栏 + 四格统计卡（el-card）+ 楼栋筛选（el-select）+ 空闲寝室表格（el-table）
 *  - 统计逻辑不变：楼栋筛选 → 过滤寝室 → 总床位 / 已占用 / 空闲 / 空闲率 → 空闲寝室列表
 *  - 数据走 api/dorm.js 双通道接口，接口失败兜底（E01 口径）；权限沿用守卫 /admin/* 宿管专属
 */
export default {
  name: 'BedStatView',
  components: { AppHeader },
  data() {
    return {
      buildings: [], // 楼栋列表（筛选项）
      rooms: [], // 寝室列表（统计对象）
      selected: null, // 楼栋筛选值：null = 全部楼栋
      loading: false,
      loadError: false
    }
  },
  computed: {
    // 楼栋筛选：选了楼栋只统计该楼寝室（一对多：一栋 → 多寝室）
    filteredRooms() {
      return this.selected ? this.rooms.filter((r) => r.buildingId === this.selected) : this.rooms
    },
    totalBeds() {
      return this.filteredRooms.reduce((s, r) => s + Number(r.capacity || 0), 0)
    },
    usedBeds() {
      // 已占用 = 各寝室在住人数（students 床位数组长度）求和
      return this.filteredRooms.reduce((s, r) => s + Number((r.students || []).length), 0)
    },
    freeBeds() {
      return this.totalBeds - this.usedBeds
    },
    freeRate() {
      return this.totalBeds ? ((this.freeBeds / this.totalBeds) * 100).toFixed(1) : '0.0'
    },
    // 入住率进度条配色（与 F2 列表页同款：0 灰 → 绿 → 橙 → 红）
    rateColors() {
      return [
        { color: '#909399', percentage: 10 },
        { color: '#67c23a', percentage: 70 },
        { color: '#e6a23c', percentage: 99 },
        { color: '#f56c6c', percentage: 100 }
      ]
    },
    // 空闲寝室列表（有余床的），派生字段：楼栋名 / 空闲数 / 入住率
    freeRooms() {
      return this.filteredRooms
        .filter((r) => Number(r.capacity || 0) - Number((r.students || []).length) > 0)
        .map((r) => ({
          ...r,
          freeNum: Number(r.capacity || 0) - Number((r.students || []).length),
          buildName: this.buildingName(r.buildingId),
          useRate: r.capacity ? Math.round(((r.students || []).length / r.capacity) * 100) : 0
        }))
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      const [buildings, rooms] = await Promise.all([getBuildings(), getRooms()])
      this.loading = false
      if (buildings === null || rooms === null) {
        this.loadError = true // 接口不可用：不崩，给空态 + 重试（E01 口径）
        this.buildings = this.rooms = []
        return
      }
      this.buildings = buildings
      this.rooms = rooms
    },
    buildingName(id) {
      const b = this.buildings.find((x) => x.id === id)
      return b ? b.name : `${id} 栋`
    },
    // 楼栋筛选切换（el-select clearable，清空 = 全部楼栋）
    onSelectChange() {
      // selected 变化由 v-model 自动同步，这里留作钩子位（与 F2 onBuildingChange 对齐口径）
    },
    goRoom(row) {
      // 点空闲寝室跳详情（动态路由 /room/:id，与 F2 列表页行为一致）
      this.$router.push(`/room/${row.id}`)
    }
  }
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="page-body" v-loading="loading">
      <!-- 接口失败兜底（E01 口径） -->
      <el-empty
        v-if="loadError"
        description="接口服务不可用：请确认已运行 npm run server（json-server :3001）"
      >
        <el-button type="primary" @click="init">重新加载</el-button>
      </el-empty>

      <template v-else>
        <!-- 四格统计卡：总床位 / 已占用 / 空闲床位 / 空闲率 -->
        <div class="stat-cards">
          <el-card class="stat-card" shadow="hover">
            <div class="stat-num">{{ totalBeds }}</div>
            <div class="stat-text">总床位</div>
          </el-card>
          <el-card class="stat-card" shadow="hover">
            <div class="stat-num">{{ usedBeds }}</div>
            <div class="stat-text">已占用</div>
          </el-card>
          <el-card class="stat-card" shadow="hover">
            <div class="stat-num free">{{ freeBeds }}</div>
            <div class="stat-text">空闲床位</div>
          </el-card>
          <el-card class="stat-card" shadow="hover">
            <div class="stat-num">{{ freeRate }}%</div>
            <div class="stat-text">空闲率</div>
          </el-card>
        </div>

        <!-- 楼栋筛选（一对多：切换后统计与列表联动） -->
        <div class="toolbar">
          <el-select
            v-model="selected"
            class="building-select"
            placeholder="全部楼栋"
            clearable
            @change="onSelectChange"
          >
            <el-option v-for="b in buildings" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
          <span class="toolbar-tip">
            共 {{ filteredRooms.length }} 间寝室 · 空闲寝室 {{ freeRooms.length }} 间
          </span>
        </div>

        <!-- 空闲寝室表格 -->
        <el-table :data="freeRooms" border stripe row-key="id">
          <el-table-column prop="roomNo" label="寝室号" width="100" align="center" />
          <el-table-column prop="buildName" label="所属楼栋" min-width="140" />
          <el-table-column label="床位（已住/容量）" width="140" align="center">
            <template #default="{ row }">
              <b>{{ row.capacity - row.freeNum }}</b> / {{ row.capacity }}
            </template>
          </el-table-column>
          <el-table-column label="空闲床位" width="110" align="center">
            <template #default="{ row }">
              <el-tag type="success" size="small">{{ row.freeNum }} 床</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="入住率" min-width="180">
            <template #default="{ row }">
              <el-progress :percentage="row.useRate" :stroke-width="10" :color="rateColors" />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="90" align="center" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="goRoom(row)">详情</el-button>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="暂无空闲寝室" />
          </template>
        </el-table>
      </template>
    </main>
  </div>
</template>

<style scoped>
.page {
  min-height: 100%;
  background: #f5f8fc;
  display: flex;
  flex-direction: column;
}

.page-body {
  flex: 1;
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 20px 24px 32px;
}

/* 四格统计卡 */
.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 20px;
}

.stat-card {
  text-align: center;
  border-radius: 10px;
  border: 1px solid #e6edf5;
}

.stat-card :deep(.el-card__body) {
  padding: 20px 12px;
}

.stat-num {
  font-size: 30px;
  font-weight: 700;
  color: #1f2d3d;
  line-height: 1.2;
}

.stat-num.free {
  color: #67c23a; /* 空闲数绿色突出（Element 成功色） */
}

.stat-text {
  margin-top: 8px;
  font-size: 13px;
  color: #8a97a8;
}

/* 筛选条 */
.toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 14px;
}

.building-select {
  width: 220px;
}

.toolbar-tip {
  font-size: 13px;
  color: #8a97a8;
}

/* 窄屏降级：四卡变两列 */
@media (max-width: 768px) {
  .stat-cards {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
