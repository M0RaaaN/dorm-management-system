<script>
import { ElMessage } from 'element-plus'
import AppHeader from '../../components/AppHeader.vue'
import {
  getRooms,
  getBuildings,
  getStudents,
  getRepairs,
  postRepair,
  putRepair,
  getStudentByStudentId
} from '../../api/dorm'
import { useUserStore } from '../../stores/user'

/**
 * F4 报修提交与处理（页面开发A · 硬指标 T5 + E7）
 * 融合后口径（F5 大融合）：repairs 表已按丰富字段重构（type / urgency / location / submitTime 等），
 * 本页与 F5「我的报修」共用同一套数据与状态口径：待处理 → 处理中 → 已完成（+ 已撤销）
 */
const STATUS_FLOW = {
  // 状态 → 下一状态 + 按钮
  待处理: { next: '处理中', action: '开始处理' },
  处理中: { next: '已完成', action: '标记完成' },
  已完成: { next: null, action: '' }
}
const STATUS_TAG_TYPE = { 待处理: 'danger', 处理中: 'primary', 已完成: 'success', 已撤销: 'info' }

export default {
  name: 'RepairsView',
  components: { AppHeader },
  data() {
    return {
      user: useUserStore(),
      repairs: [],
      rooms: [],
      buildings: [],
      studentMap: {}, // reporterId → 学生姓名
      myStudent: null, // 学生登录者对应的学生记录（含数字 id / roomId）
      statusFilter: '全部', // E7 状态筛选（含融合新增的已撤销态）
      loading: false,
      loadError: false,
      form: { type: '', urgency: '一般', desc: '' }, // 学生提交表单（丰富字段版）
      submitting: false,
      formRules: {
        type: [{ required: true, message: '请选择报修类型', trigger: 'change' }],
        desc: [
          { required: true, message: '请描述故障情况', trigger: 'blur' },
          { min: 5, max: 100, message: '5 - 100 个字符', trigger: 'blur' }
        ]
      }
    }
  },
  computed: {
    statuses() {
      return ['全部', '待处理', '处理中', '已完成', '已撤销']
    },
    // 学生视角：只看自己提交的（reporterId = 学生数字 id）
    visibleRepairs() {
      if (this.user.isManager) {
        return this.statusFilter === '全部' ? this.repairs : this.repairs.filter((r) => r.status === this.statusFilter)
      }
      const myId = this.myStudent ? this.myStudent.id : -1
      const mine = this.repairs.filter((r) => r.reporterId === myId)
      return this.statusFilter === '全部' ? mine : mine.filter((r) => r.status === this.statusFilter)
    },
    // 我的寝室（提交表单展示，只读）
    myRoomText() {
      if (!this.myStudent || !this.myStudent.roomId) return '未分配寝室'
      const room = this.rooms.find((r) => r.id === this.myStudent.roomId)
      return room ? `${room.roomNo} 寝` : '—'
    },
    canSubmit() {
      return !!this.myStudent && !!this.myStudent.roomId
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      // 学生需先按学号定位自己的学生记录（拿到数字 id 与所在寝室）
      const tasks = [getRepairs(), getRooms(), getBuildings(), getStudents()]
      if (!this.user.isManager && this.user.studentId) {
        tasks.push(getStudentByStudentId(this.user.studentId))
      }
      const [repairs, rooms, buildings, students, myStudent] = await Promise.all(tasks)
      this.loading = false
      if (repairs === null || rooms === null || buildings === null || students === null) {
        this.loadError = true
        this.repairs = this.rooms = this.buildings = []
        return
      }
      this.repairs = repairs
      this.rooms = rooms
      this.buildings = buildings
      this.studentMap = {}
      students.forEach((s) => {
        this.studentMap[s.id] = s.name
      })
      if (myStudent !== undefined) {
        // getStudentByStudentId 兜底返回 null（接口不可用），不影响主列表展示
        this.myStudent = myStudent
        if (myStudent === null) {
          ElMessage.warning('未能定位你的学生档案，报修提交暂不可用')
        }
      }
    },
    roomText(roomId) {
      const room = this.rooms.find((r) => r.id === roomId)
      return room ? `${room.roomNo} 寝` : `#${roomId}`
    },
    reporterText(row) {
      // 融合后 repairs 自带 reporter 姓名；兼容旧数据回退 studentMap
      return row.reporter || this.studentMap[row.reporterId] || `#${row.reporterId}`
    },
    // 报修位置（楼栋名 + 寝室号），POST 时写入 location 字段
    locationText() {
      if (!this.myStudent || !this.myStudent.roomId) return ''
      const room = this.rooms.find((r) => r.id === this.myStudent.roomId)
      if (!room) return ''
      const b = this.buildings.find((x) => x.id === room.buildingId)
      return `${b ? b.name : ''} ${room.roomNo}室`
    },
    nowString() {
      // 与 db.json 存量数据同格式：YYYY-MM-DD HH:mm
      const d = new Date()
      const p = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
    },
    statusTagType(status) {
      return STATUS_TAG_TYPE[status] || 'info'
    },
    flowInfo(row) {
      return STATUS_FLOW[row.status] || { next: null, action: '' }
    },

    /* ---------- 学生：提交报修（POST，丰富字段版，与 F5 新增报修同口径）---------- */
    async submitRepair() {
      try {
        await this.$refs.repairForm.validate()
      } catch {
        return
      }
      if (!this.canSubmit || this.submitting) return
      this.submitting = true
      // 新工单：状态从「待处理」起步，走完整状态流转链
      const repair = {
        roomId: this.myStudent.roomId,
        reporterId: this.myStudent.id,
        reporter: this.myStudent.name,
        phone: this.myStudent.phone,
        location: this.locationText(),
        submitTime: this.nowString(),
        type: this.form.type,
        urgency: this.form.urgency,
        desc: this.form.desc.trim(),
        status: '待处理',
        images: []
      }
      const res = await postRepair(repair)
      this.submitting = false
      if (res === null) {
        ElMessage.error('提交失败：接口服务不可用，请确认已运行 npm run server')
        return
      }
      ElMessage.success('报修已提交，等待宿管处理')
      this.form.type = ''
      this.form.desc = ''
      this.init()
    },

    /* ---------- 宿管：状态流转（PUT）---------- */
    async advance(row) {
      const { next, action } = this.flowInfo(row)
      if (!next) return
      // put 全量对象（json-server 全量替换）
      const res = await putRepair(row.id, { ...row, status: next })
      if (res === null) {
        ElMessage.error(`${action}失败：接口服务不可用`)
        this.init()
        return
      }
      ElMessage.success(`工单已${action}，当前状态：${next}`)
      this.init()
    }
  }
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="page-body">
      <!-- E7 报修历史筛选（按状态） -->
      <div class="toolbar">
        <el-radio-group v-model="statusFilter">
          <el-radio-button v-for="s in statuses" :key="s" :value="s">{{ s }}</el-radio-button>
        </el-radio-group>
        <span class="toolbar-tip">
          <template v-if="user.isManager">全部工单 {{ visibleRepairs.length }} 条</template>
          <template v-else>我的报修 {{ visibleRepairs.length }} 条</template>
        </span>
        <span v-if="!user.isManager" class="flow-legend">
          流转：待处理 → 处理中 → 已完成
        </span>
      </div>

      <!-- 学生端：提交报修（POST） -->
      <el-card v-if="!user.isManager" class="submit-card" shadow="never">
        <template #header><b>提交报修</b></template>
        <el-form
          ref="repairForm"
          :model="form"
          :rules="formRules"
          label-position="top"
          :disabled="!canSubmit"
        >
          <el-form-item label="报修寝室">
            <el-input :model-value="myRoomText" disabled style="width: 220px" />
          </el-form-item>
          <el-form-item label="报修类型" prop="type">
            <el-select v-model="form.type" placeholder="请选择类型" style="width: 220px">
              <el-option label="水电" value="水电" />
              <el-option label="家具" value="家具" />
              <el-option label="空调" value="空调" />
              <el-option label="门锁" value="门锁" />
              <el-option label="网络" value="网络" />
            </el-select>
          </el-form-item>
          <el-form-item label="紧急程度">
            <el-radio-group v-model="form.urgency">
              <el-radio label="一般" value="一般" />
              <el-radio label="紧急" value="紧急" />
            </el-radio-group>
          </el-form-item>
          <el-form-item label="故障描述" prop="desc">
            <el-input
              v-model="form.desc"
              type="textarea"
              :rows="3"
              maxlength="100"
              show-word-limit
              placeholder="例：水龙头漏水，关不紧"
            />
          </el-form-item>
          <el-button
            type="primary"
            :loading="submitting"
            :disabled="!canSubmit"
            @click="submitRepair"
          >
            提交报修
          </el-button>
        </el-form>
        <el-alert v-if="!canSubmit" type="warning" :closable="false" title="未分配寝室，暂无法提交报修" />
      </el-card>

      <!-- 工单列表（宿管 = 全部 + 处理操作；学生 = 我的报修） -->
      <el-table :data="visibleRepairs" v-loading="loading" border stripe row-key="id">
        <el-table-column prop="id" label="工单号" width="80" align="center" />
        <el-table-column label="寝室" width="100" align="center">
          <template #default="{ row }">{{ roomText(row.roomId) }}</template>
        </el-table-column>
        <el-table-column prop="desc" label="故障描述" min-width="170" show-overflow-tooltip />
        <el-table-column prop="type" label="类型" width="80" align="center">
          <template #default="{ row }">{{ row.type || '—' }}</template>
        </el-table-column>
        <el-table-column label="报修人" width="100" align="center">
          <template #default="{ row }">{{ reporterText(row) }}</template>
        </el-table-column>
        <el-table-column prop="submitTime" label="报修时间" width="160" align="center" />

        <el-table-column label="状态" width="92" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="statusTagType(row.status)">{{ row.status }}</el-tag>
          </template>
        </el-table-column>

        <el-table-column v-if="user.isManager" label="操作" width="110" align="center" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="flowInfo(row).next"
              type="primary"
              link
              size="small"
              @click="advance(row)"
            >
              {{ flowInfo(row).action }}
            </el-button>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>

        <template #empty>
          <el-empty
            :description="
              loadError
                ? '接口服务不可用：请确认已运行 npm run server（json-server :3001）'
                : statusFilter === '全部'
                  ? '暂无报修工单'
                  : `暂无「${statusFilter}」的工单`
            "
          />
        </template>
      </el-table>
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
  max-width: 1000px;
  margin: 0 auto;
  padding: 20px 24px 32px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 14px;
}

.toolbar-tip {
  font-size: 13px;
  color: #8a97a8;
}

.flow-legend {
  margin-left: auto;
  font-size: 12px;
  color: #a8abb2;
}

.submit-card {
  margin-bottom: 16px;
  border: 1px solid #e6edf5;
}

.muted {
  color: #c0c4cc;
}
</style>
