<script>
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../../components/AppHeader.vue'
import { getBuildings, getRooms, getFees, postFee, putFee, deleteFee } from '../../api/dorm'

/**
 * O8 水电费录入与展示——宿管端（/admin/fees，分工表机动项）
 *
 * 职责：
 *  - 全部账单列表（按月倒序）＋ 月份筛选
 *  - 录入 / 编辑（Dialog 表单）：选寝室 → 填水电抄表数 → 单价固定口径 → 自动算金额
 *  - 标记缴费（PUT paid 流转）、删除误录（DELETE，二次确认）
 *  - 学生端的「我的水电费」共用同一 fees 表（MyFeesView 按 roomId 过滤本寝室账单）
 */
export default {
  name: 'FeesView',
  components: { AppHeader },
  data() {
    return {
      buildings: [],
      rooms: [],
      fees: [],
      loading: false,
      loadError: false,
      monthFilter: '', // 月份筛选（空 = 全部）
      // 录入 / 编辑 Dialog
      dialog: {
        visible: false,
        mode: 'add', // add | edit
        form: { roomId: null, month: '', water: null, electric: null, paid: false, note: '' },
        submitting: false
      },
      // 抄表数字段规则
      formRules: {
        roomId: [{ required: true, message: '请选择寝室', trigger: 'change' }],
        month: [{ required: true, message: '请选择账单月份', trigger: 'change' }],
        water: [
          { required: true, message: '请输入用水量（吨）', trigger: 'blur' },
          { type: 'number', min: 0, message: '不能为负', trigger: 'blur' }
        ],
        electric: [
          { required: true, message: '请输入用电量（度）', trigger: 'blur' },
          { type: 'number', min: 0, message: '不能为负', trigger: 'blur' }
        ]
      },
      // 单价口径（课程演示数据口径固定；真实场景可扩展为可编辑）
      waterUnit: 3.5,
      electricUnit: 0.62
    }
  },
  computed: {
    // 月份筛选（下拉项 = 数据里出现过的月份）
    monthOptions() {
      return [...new Set(this.fees.map((f) => f.month))].sort().reverse()
    },
    // 列表行加工：楼栋名 / 金额计算 / 是否逾期提示
    feeRows() {
      const rows = this.monthFilter ? this.fees.filter((f) => f.month === this.monthFilter) : this.fees
      return rows.map((f) => ({
        ...f,
        buildName: this.buildingName(f.roomId),
        roomNo: this.roomText(f.roomId),
        waterFee: this.round2((Number(f.water) || 0) * this.waterUnit),
        electricFee: this.round2((Number(f.electric) || 0) * this.electricUnit),
        total: this.round2(
          (Number(f.water) || 0) * this.waterUnit + (Number(f.electric) || 0) * this.electricUnit
        )
      }))
    },
    // 未缴费合计（顶栏提示用）
    unpaidTotal() {
      return this.round2(this.feeRows.filter((f) => !f.paid).reduce((s, f) => s + f.total, 0))
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      const [buildings, rooms, fees] = await Promise.all([getBuildings(), getRooms(), getFees()])
      this.loading = false
      if (buildings === null || rooms === null || fees === null) {
        this.loadError = true // E01 口径：接口不可用不崩
        this.buildings = this.rooms = this.fees = []
        return
      }
      this.buildings = buildings
      this.rooms = rooms
      // 月份倒序（新账单在前）
      this.fees = fees.slice().sort((a, b) => (a.month < b.month ? 1 : -1))
    },
    roomText(roomId) {
      const room = this.rooms.find((r) => r.id === roomId)
      return room ? `${room.roomNo} 寝` : `#${roomId}`
    },
    buildingName(roomId) {
      const room = this.rooms.find((r) => r.id === roomId)
      if (!room) return '—'
      const b = this.buildings.find((x) => x.id === room.buildingId)
      return b ? b.name : '—'
    },
    round2(n) {
      return Math.round(n * 100) / 100
    },

    /* ---------- 录入 / 编辑 ---------- */
    openAdd() {
      this.dialog.mode = 'add'
      this.dialog.form = {
        roomId: null,
        month: this.currentMonth(),
        water: null,
        electric: null,
        paid: false,
        note: ''
      }
      this.dialog.visible = true
    },
    openEdit(row) {
      this.dialog.mode = 'edit'
      // 带 id：submitFee 编辑分支 PUT /fees/:id 靠它定位记录
      const { id, roomId, month, water, electric, paid, note } = row
      this.dialog.form = { id, roomId, month, water, electric, paid, note }
      this.dialog.visible = true
    },
    currentMonth() {
      const d = new Date()
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    },
    dialogTitle() {
      return this.dialog.mode === 'add' ? '录入水电费' : '编辑水电费'
    },
    // Dialog 实时合计预览
    dialogTotal() {
      const { water, electric } = this.dialog.form
      return this.round2((Number(water) || 0) * this.waterUnit + (Number(electric) || 0) * this.electricUnit)
    },
    async submitFee() {
      try {
        await this.$refs.feeForm.validate()
      } catch {
        return // 校验未过：红字已提示
      }
      if (this.dialog.submitting) return
      this.dialog.submitting = true
      const { mode, form } = this.dialog
      const body = {
        roomId: form.roomId,
        month: form.month,
        water: Number(form.water),
        electric: Number(form.electric),
        waterUnit: this.waterUnit,
        electricUnit: this.electricUnit,
        paid: !!form.paid,
        recorder: '王宿管', // 录入人 = 当前宿管（与演示数据口径一致）
        note: form.note || ''
      }
      const res = mode === 'add' ? await postFee(body) : await putFee(form.id, { ...form, ...body })
      this.dialog.submitting = false
      if (res === null) {
        ElMessage.error('保存失败：接口服务不可用')
        return
      }
      ElMessage.success(mode === 'add' ? '水电费已录入' : '水电费已更新')
      this.dialog.visible = false
      this.init()
    },

    /* ---------- 缴费流转 / 删除 ---------- */
    async togglePaid(row) {
      const res = await putFee(row.id, { ...row, paid: !row.paid })
      if (res === null) {
        ElMessage.error('操作失败：接口服务不可用')
        this.init()
        return
      }
      ElMessage.success(row.paid ? '已标记为未缴费' : '已标记缴费')
      this.init()
    },
    async removeFee(row) {
      try {
        await ElMessageBox.confirm(
          `确认删除 ${row.buildName} ${row.month} 的水电费账单？`,
          '删除确认',
          { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }
        )
      } catch {
        return
      }
      const res = await deleteFee(row.id)
      if (res === null) {
        ElMessage.error('删除失败：接口服务不可用')
        return
      }
      ElMessage.success('账单已删除')
      this.init()
    }
  }
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="page-body">
      <div class="toolbar">
        <el-button type="primary" @click="openAdd">录入水电费</el-button>
        <el-select v-model="monthFilter" class="month-select" placeholder="全部月份" clearable>
          <el-option v-for="m in monthOptions" :key="m" :label="m + ' 月'" :value="m" />
        </el-select>
        <span class="toolbar-tip">
          共 {{ feeRows.length }} 条账单 · 未缴费合计 <b class="danger">{{ unpaidTotal }}</b> 元
        </span>
      </div>

      <el-table :data="feeRows" v-loading="loading" border stripe row-key="id">
        <el-table-column prop="month" label="账单月份" width="100" align="center" />
        <el-table-column label="寝室" width="90" align="center">
          <template #default="{ row }">{{ row.roomNo }}</template>
        </el-table-column>
        <el-table-column label="所属楼栋" min-width="130">
          <template #default="{ row }">{{ row.buildName }}</template>
        </el-table-column>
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
        <el-table-column label="缴费状态" width="96" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.paid ? 'success' : 'danger'">
              {{ row.paid ? '已缴费' : '未缴费' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" align="center" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="openEdit(row)">编辑</el-button>
            <el-button
              :type="row.paid ? 'info' : 'success'"
              link
              size="small"
              @click="togglePaid(row)"
            >
              {{ row.paid ? '撤销缴费' : '标记缴费' }}
            </el-button>
            <el-button type="danger" link size="small" @click="removeFee(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty
            :description="
              loadError
                ? '接口服务不可用：请确认已运行 npm run server'
                : monthFilter
                  ? `暂无「${monthFilter}」的账单`
                  : '暂无水电费账单'
            "
          />
        </template>
      </el-table>

      <!-- 录入 / 编辑 Dialog -->
      <el-dialog v-model="dialog.visible" :title="dialogTitle()" width="460px" :close-on-click-modal="false">
        <el-form ref="feeForm" :model="dialog.form" :rules="formRules" label-width="90px">
          <el-form-item label="寝室" prop="roomId">
            <el-select v-model="dialog.form.roomId" placeholder="选择寝室" style="width: 100%">
              <el-option
                v-for="r in rooms"
                :key="r.id"
                :label="`${buildingName(r.id)} ${r.roomNo} 寝`"
                :value="r.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="账单月份" prop="month">
            <el-date-picker
              v-model="dialog.form.month"
              type="month"
              value-format="YYYY-MM"
              placeholder="选择月份"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="用水量（吨）" prop="water">
            <el-input-number v-model="dialog.form.water" :min="0" :precision="1" style="width: 100%" />
          </el-form-item>
          <el-form-item label="用电量（度）" prop="electric">
            <el-input-number v-model="dialog.form.electric" :min="0" :precision="1" style="width: 100%" />
          </el-form-item>
          <el-form-item label="水/电单价">
            <span class="unit-tip">{{ waterUnit }} 元/吨 ｜ {{ electricUnit }} 元/度</span>
          </el-form-item>
          <el-form-item label="合计预览">
            <b class="total-preview">{{ dialogTotal() }} 元</b>
          </el-form-item>
          <el-form-item label="缴费状态">
            <el-switch v-model="dialog.form.paid" active-text="已缴费" inactive-text="未缴费" />
          </el-form-item>
          <el-form-item label="备注">
            <el-input v-model="dialog.form.note" maxlength="50" placeholder="选填" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="dialog.visible = false">取消</el-button>
          <el-button type="primary" :loading="dialog.submitting" @click="submitFee">
            {{ dialog.mode === 'add' ? '确认录入' : '保存修改' }}
          </el-button>
        </template>
      </el-dialog>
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

.toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 14px;
}

.month-select {
  width: 140px;
}

.toolbar-tip {
  font-size: 13px;
  color: #8a97a8;
}

.danger {
  color: #f56c6c;
}

.unit-tip {
  font-size: 13px;
  color: #8a97a8;
}

.total-preview {
  font-size: 18px;
  color: #409eff;
}
</style>
