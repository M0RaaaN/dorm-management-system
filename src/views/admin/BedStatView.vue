<script>
import { getBuildings, getRooms } from '../../api/dorm'

/**
 * E6 空床位统计面板（Vant 移动端 · 组长模块）
 *
 * 说明：本页参考组员构建产物中的 BedStat 设计以源码完整实现（产物内为半成品：
 * 数据加载为空 TODO、楼栋筛选 type="select" 在 Vant 4 不生效），并统一到项目口径：
 *  - 数据走 api/dorm.js 双通道接口，接口失败兜底（E01 口径）
 *  - 角色权限沿用路由守卫 MANAGER_ONLY（/admin/* 仅宿管），不另设 admin 口径
 *
 * 统计逻辑与产物一致：楼栋筛选 → 过滤寝室 → 总床位 / 已占用 / 空闲 / 空闲率 → 空闲寝室列表
 */
export default {
  name: 'BedStatView',
  data() {
    return {
      buildings: [], // 楼栋列表（筛选项）
      rooms: [], // 寝室列表（统计对象）
      selected: null, // 楼栋筛选值：null = 全部楼栋
      showPicker: false, // 楼栋选择器弹层
      loading: false,
      loadError: false
    }
  },
  computed: {
    // 楼栋筛选：选了楼栋只统计该楼寝室（一对多：一栋 → 多寝室）
    // 注意：rooms 数据字段是 buildingId（产物内误写 buildId，导致筛选失效与楼栋名 undefined）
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
    // 空闲寝室列表（有余床的），补产物期望的派生字段：buildName / freeNum
    freeRooms() {
      return this.filteredRooms
        .filter((r) => Number(r.capacity || 0) - Number((r.students || []).length) > 0)
        .map((r) => ({
          ...r,
          freeNum: Number(r.capacity || 0) - Number((r.students || []).length),
          buildName: this.buildingName(r.buildingId)
        }))
    },
    // Picker 数据源（Vant 标准方案：van-popup + van-picker，替代产物中不生效的 field type=select）
    pickerColumns() {
      return [
        { text: '全部楼栋', value: null },
        ...this.buildings.map((b) => ({ text: b.name, value: b.id }))
      ]
    },
    selectedName() {
      const b = this.buildings.find((x) => x.id === this.selected)
      return b ? b.name : ''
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
    onPickerConfirm({ selectedValues, selectedOptions }) {
      // 单列 Picker：selectedOptions[0].value 即楼栋 id（null = 全部）
      this.selected = selectedOptions[0]?.value ?? null
      this.showPicker = false
    },
    goRoom(room) {
      // 点空闲寝室跳详情（动态路由 /room/:id，与 F2 列表页行为一致）
      this.$router.push(`/room/${room.id}`)
    }
  }
}
</script>

<template>
  <div class="phone-shell">
    <div class="bed-stat-page">
      <van-nav-bar title="E6 空床位统计" />

      <!-- 四格统计：总床位 / 已占用 / 空闲床位 / 空闲率 -->
      <van-grid :column-num="2" class="stat-grid">
        <!-- Vant GridItem 无 label 属性（产物内用法不生效）：用默认插槽自定义统计卡片 -->
        <van-grid-item>
          <div class="stat-cell"><div class="stat-num">{{ totalBeds }}</div><div class="stat-text">总床位</div></div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-cell"><div class="stat-num">{{ usedBeds }}</div><div class="stat-text">已占用</div></div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-cell"><div class="stat-num free">{{ freeBeds }}</div><div class="stat-text">空闲床位</div></div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-cell"><div class="stat-num">{{ freeRate }}%</div><div class="stat-text">空闲率</div></div>
        </van-grid-item>
      </van-grid>

      <!-- 楼栋筛选：readonly field + popup picker（Vant 标准下拉方案） -->
      <van-cell-group class="filter-area">
        <van-field
          :model-value="selectedName"
          label="筛选楼栋"
          placeholder="全部楼栋"
          readonly
          is-link
          @click="showPicker = true"
        />
      </van-cell-group>

      <!-- 空闲寝室列表 -->
      <van-cell-group title="空闲寝室列表">
        <van-empty
          v-if="loadError"
          description="接口服务不可用：请确认已运行 npm run server"
        />
        <van-empty v-else-if="!freeRooms.length" description="暂无空闲寝室" />
        <van-cell
          v-for="r in freeRooms"
          :key="r.id"
          clickable
          :title="`${r.buildName} ${r.roomNo}`"
          :label="`容量：${r.capacity}｜空闲：${r.freeNum}`"
          @click="goRoom(r)"
        />
      </van-cell-group>

      <div v-if="loadError" class="retry-bar">
        <van-button type="primary" size="small" plain @click="init">重新加载</van-button>
      </div>

      <van-popup v-model:show="showPicker" position="bottom" round>
        <van-picker
          title="选择楼栋"
          :columns="pickerColumns"
          @confirm="onPickerConfirm"
          @cancel="showPicker = false"
        />
      </van-popup>

      <van-overlay :show="loading" class="stat-loading">
        <van-loading type="spinner" color="#1989fa" />
      </van-overlay>
    </div>
  </div>
</template>

<style scoped>
.bed-stat-page {
  min-height: 640px; /* 与手机壳容器等高，保证深色边框内完整背景 */
  background: #f7f8fa;
  padding-bottom: 16px;
}

.stat-grid {
  margin-bottom: 12px;
}

/* 统计卡片：数字大字 + 说明小字（插槽自定义渲染） */
.stat-grid :deep(.van-grid-item__content) {
  padding: 14px 8px;
}

.stat-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.stat-num {
  font-size: 24px;
  font-weight: 700;
  color: #323233;
  line-height: 1.2;
}

.stat-num.free {
  color: #07c160; /* 空闲数用 Vant 成功色突出 */
}

.stat-text {
  margin-top: 6px;
  font-size: 12px;
  color: #969799;
}

.filter-area {
  margin-bottom: 8px;
}

.retry-bar {
  text-align: center;
  padding: 8px 0;
}

.stat-loading {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
