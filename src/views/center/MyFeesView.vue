<script>
import { getRooms, getBuildings, getStudentByStudentId, getFeesByRoom } from '../../api/dorm'
import { useUserStore } from '../../stores/user'

/**
 * O8 水电费录入与展示——学生端「我的水电费」（个人中心子页 /center/my-fees）
 *
 * 职责（学生只读视角）：
 *  - 登录人所在寝室的账单列表（月度倒序）
 *  - 金额按 db 单价口径计算：水费 / 电费 / 合计
 *  - 缴费状态标色（未缴红色，提示及时缴费）；本人床位的人均分摊参考
 *  - 数据来自 fees 表（宿管端录入后这里即刻可见，同一数据源）
 */
export default {
  name: 'MyFeesView',
  data() {
    return {
      userStore: useUserStore(),
      myStudent: null,
      rooms: [],
      buildings: [],
      fees: [],
      loading: false,
      loadError: false
    }
  },
  computed: {
    // 我的寝室文本（表头展示）
    myRoomText() {
      if (!this.myStudent || !this.myStudent.roomId) return '未分配寝室'
      const room = this.rooms.find((r) => r.id === this.myStudent.roomId)
      if (!room) return '—'
      const b = this.buildings.find((x) => x.id === room.buildingId)
      return `${b ? b.name : ''} ${room.roomNo} 寝`
    },
    // 未缴费账单提示
    unpaidCount() {
      return this.feeRows.filter((f) => !f.paid).length
    },
    // 账单行加工：金额计算 + 人均分摊（按寝室在住人数）
    feeRows() {
      const room = this.rooms.find((r) => r.id === (this.myStudent && this.myStudent.roomId))
      const capacity = room ? room.students.length : 1
      return this.fees.map((f) => {
        const waterFee = this.round2((Number(f.water) || 0) * (Number(f.waterUnit) || 3.5))
        const electricFee = this.round2((Number(f.electric) || 0) * (Number(f.electricUnit) || 0.62))
        const total = this.round2(waterFee + electricFee)
        return {
          ...f,
          waterFee,
          electricFee,
          total,
          perCapita: this.round2(total / Math.max(capacity, 1)) // 人均参考（寝室分摊口径）
        }
      })
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      // 学生档案（定位寝室） + 宿舍上下文 + 本寝室账单
      const tasks = [getRooms(), getBuildings()]
      if (this.userStore.studentId) {
        tasks.push(getStudentByStudentId(this.userStore.studentId))
      }
      const [rooms, buildings, myStudent] = await Promise.all(tasks)
      this.loading = false
      if (rooms === null || buildings === null) {
        this.loadError = true
        this.rooms = this.buildings = []
        return
      }
      this.rooms = rooms
      this.buildings = buildings
      this.myStudent = myStudent || null
      // 按寝室拉账单（接口层已倒序）
      if (this.myStudent && this.myStudent.roomId) {
        const fees = await getFeesByRoom(this.myStudent.roomId)
        if (fees === null) {
          this.loadError = true
          this.fees = []
          return
        }
        this.fees = fees
      } else {
        this.fees = []
      }
    },
    round2(n) {
      return Math.round(n * 100) / 100
    }
  }
}
</script>

<template>
  <div>
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px">
      <h3 style="margin: 0; color: #303133">我的水电费</h3>
      <span style="font-size: 13px; color: #8a97a8">{{ myRoomText }}</span>
    </div>

    <el-alert
      v-if="unpaidCount > 0"
      :title="`有 ${unpaidCount} 笔账单未缴费，请及时缴费（合计 ${round2(feeRows.filter(f => !f.paid).reduce((s, f) => s + f.total, 0))} 元）`"
      type="warning"
      :closable="false"
      style="margin-bottom: 16px"
    />

    <el-empty v-if="loadError" description="接口服务不可用：请确认已运行 npm run server">
      <el-button type="primary" @click="init">重新加载</el-button>
    </el-empty>

    <el-empty v-else-if="!myStudent || !myStudent.roomId" description="未分配寝室，暂无水电费账单" />

    <el-table v-else :data="feeRows" v-loading="loading" border stripe row-key="id">
      <el-table-column prop="month" label="账单月份" width="100" align="center" />
      <el-table-column label="用水（吨）" width="110" align="center">
        <template #default="{ row }">{{ row.water }}</template>
      </el-table-column>
      <el-table-column label="水费（元）" width="100" align="center">
        <template #default="{ row }">{{ row.waterFee }}</template>
      </el-table-column>
      <el-table-column label="用电（度）" width="110" align="center">
        <template #default="{ row }">{{ row.electric }}</template>
      </el-table-column>
      <el-table-column label="电费（元）" width="100" align="center">
        <template #default="{ row }">{{ row.electricFee }}</template>
      </el-table-column>
      <el-table-column label="合计（元）" width="100" align="center">
        <template #default="{ row }"><b>{{ row.total }}</b></template>
      </el-table-column>
      <el-table-column label="人均分摊" width="100" align="center">
        <template #default="{ row }">{{ row.perCapita }} 元</template>
      </el-table-column>
      <el-table-column label="缴费状态" width="96" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="row.paid ? 'success' : 'danger'">
            {{ row.paid ? '已缴费' : '未缴费' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="备注" min-width="120">
        <template #default="{ row }">{{ row.note || '—' }}</template>
      </el-table-column>
      <template #empty>
        <el-empty description="本寝室暂无水电费账单" />
      </template>
    </el-table>
  </div>
</template>

<style scoped>
/* 复用个人中心内容区风格 */
</style>
