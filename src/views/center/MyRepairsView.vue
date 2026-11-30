<script>
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { getRepairs, postRepair, putRepair, getRooms, getBuildings, getStudentByStudentId } from '../../api/dorm'
import { useUserStore } from '../../stores/user'

/**
 * F5 我的报修（尹佳怡分支融合版）
 *
 * 融合改动（组长交接书六件事）：
 *  - 任务1 接真实接口：报修列表来自 GET /repairs（按登录人 reporterId 过滤）；
 *    新增报修 POST /repairs、撤销 / 满意度评价 PUT /repairs/:id 全部真实写库
 *  - 任务2 登录人联动：报修人 = 登录学生（student01 = 陈晓明），联系人/位置自动带出
 *  - 任务3 状态口径统一：她的「待受理」改为「已处理」链路的「待处理」；
 *    全链路一套词：待处理 → 处理中 → 已完成（+她新增的已撤销，保留）
 *  - 任务4 字段对齐：db.json repairs 已按她的丰富字段重构（type / urgency / location / submitTime 等）
 *  - 任务5 选项式 API 转换（课程 T1 口径）
 */
export default {
  name: 'MyRepairsView',
  components: { Plus },
  data() {
    return {
      userStore: useUserStore(),
      myStudent: null, // 登录学生档案（reporterId 过滤与联系人信息用）
      repairs: [],
      rooms: [],
      buildings: [],
      loading: false,
      loadError: false,
      // E7 状态筛选（口径统一后的四态；默认聚焦待处理）
      currentStatus: '待处理',
      // 详情弹窗
      dialogVisible: false,
      currentRepair: null,
      // 新增报修弹窗
      addDialogVisible: false,
      addForm: { type: '', urgency: '一般', desc: '' },
      submitting: false,
      addRules: {
        type: [{ required: true, message: '请选择报修类型', trigger: 'change' }],
        desc: [{ required: true, message: '请填写问题描述', trigger: 'blur' }]
      },
      // 满意度评价弹窗
      showRateDialog: false,
      rateForm: { score: 5, comment: '' }
    }
  },
  computed: {
    // el-button 的 icon 属性需传组件对象；选项式 API 下模板取不到局部导入的 Plus（Vue 警告），
    // 经 computed 暴露给模板
    plusIcon() {
      return Plus
    },
    // 我的报修 = 登录人提交的 + 当前状态筛选（数据来自 db.json，改库页面即变）
    filteredData() {
      const myId = this.myStudent ? this.myStudent.id : -1
      return this.repairs.filter((r) => r.reporterId === myId && r.status === this.currentStatus)
    },
    // 报修位置：登录人所在寝室（楼栋名 + 寝室号），新增报修自动带出
    myLocation() {
      if (!this.myStudent || !this.myStudent.roomId) return ''
      const room = this.rooms.find((r) => r.id === this.myStudent.roomId)
      if (!room) return ''
      const b = this.buildings.find((x) => x.id === room.buildingId)
      return `${b ? b.name : ''} ${room.roomNo}室`
    },
    // 联系人（姓名 + 脱敏电话，展示口径与原设计一致）
    myContact() {
      if (!this.myStudent) return ''
      const p = this.myStudent.phone || ''
      return `${this.myStudent.name} (${p.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')})`
    }
  },
  mounted() {
    this.init()
  },
  methods: {
    async init() {
      this.loading = true
      this.loadError = false
      const tasks = [getRepairs(), getRooms(), getBuildings()]
      if (this.userStore.studentId) {
        tasks.push(getStudentByStudentId(this.userStore.studentId))
      }
      const [repairs, rooms, buildings, myStudent] = await Promise.all(tasks)
      this.loading = false
      if (repairs === null || rooms === null || buildings === null) {
        this.loadError = true
        this.repairs = []
        return
      }
      this.repairs = repairs
      this.rooms = rooms
      this.buildings = buildings
      this.myStudent = myStudent || null
    },
    getTagType(status) {
      // 口径统一后的四态配色（待受理 → 待处理）
      const map = { 待处理: 'danger', 处理中: 'warning', 已完成: 'success', 已撤销: 'info' }
      return map[status] || 'info'
    },
    // el-steps 进度：提交 → 待处理 → 处理中 → 完成（撤销单回到第 0 步）
    getStepActive(status) {
      if (status === '待处理') return 1
      if (status === '处理中') return 2
      if (status === '已完成') return 3
      return 0
    },
    nowString() {
      // 与 db.json 存量数据同格式：YYYY-MM-DD HH:mm
      const d = new Date()
      const p = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
    },

    /* ---------- 详情弹窗 ---------- */
    showRepairDetail(row) {
      this.currentRepair = row
      this.dialogVisible = true
    },

    /* ---------- 撤销报修（PUT 真实写库） ---------- */
    handleCancelRepair() {
      ElMessageBox.prompt('请输入撤销报修的原因', '撤销确认', {
        confirmButtonText: '确认撤销',
        cancelButtonText: '取消',
        inputPlaceholder: '例如：我自己修好了 / 填错了...',
        inputValidator: (value) => {
          if (!value) return '撤销原因不能为空哦！'
          return true
        }
      })
        .then(async ({ value }) => {
          const row = this.currentRepair
          const res = await putRepair(row.id, {
            ...row,
            status: '已撤销',
            cancelTime: this.nowString(),
            cancelReason: value
          })
          if (res === null) {
            ElMessage.error('撤销失败：接口服务不可用')
            return
          }
          ElMessage.success('报修单已撤销')
          this.dialogVisible = false
          this.currentStatus = '已撤销'
          this.init() // 重拉，保证界面与 db.json 一致
        })
        .catch(() => {})
    },

    /* ---------- 新增报修（POST 真实写库） ---------- */
    openAddDialog() {
      // 位置/联系人自动带出登录人信息，不可编辑（报修位置 = 所在寝室）
      this.addForm = { type: '', urgency: '一般', desc: '' }
      this.addDialogVisible = true
    },
    async submitAddForm() {
      try {
        await this.$refs.addFormRef.validate()
      } catch {
        return
      }
      if (!this.myStudent || this.submitting) return
      this.submitting = true
      const repair = {
        // id 由 json-server 自增分配，不传
        roomId: this.myStudent.roomId,
        reporterId: this.myStudent.id,
        reporter: this.myStudent.name,
        phone: this.myStudent.phone,
        location: this.myLocation,
        submitTime: this.nowString(),
        type: this.addForm.type,
        urgency: this.addForm.urgency,
        desc: this.addForm.desc.trim(),
        status: '待处理',
        images: []
      }
      const res = await postRepair(repair)
      this.submitting = false
      if (res === null) {
        ElMessage.error('提交失败：接口服务不可用，请确认已运行 npm run server')
        return
      }
      ElMessage.success('报修提交成功！')
      this.addDialogVisible = false
      this.currentStatus = '待处理'
      this.init()
    },

    /* ---------- 满意度评价（PUT 真实写库） ---------- */
    openRateDialog() {
      this.rateForm = { score: 5, comment: '' }
      this.showRateDialog = true
    },
    async submitRate() {
      if (this.rateForm.score === 0) {
        ElMessage.warning('请至少给一颗星哦！')
        return
      }
      const row = this.currentRepair
      const res = await putRepair(row.id, {
        ...row,
        rating: this.rateForm.score,
        ratingComment: this.rateForm.comment
      })
      if (res === null) {
        ElMessage.error('评价失败：接口服务不可用')
        return
      }
      ElMessage.success('感谢您的评价！')
      this.showRateDialog = false
      this.init()
    }
  }
}
</script>

<template>
  <div>
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px">
      <h3 style="margin: 0; color: #303133">报修记录</h3>

      <div style="display: flex; gap: 16px; align-items: center">
        <!-- E7 状态筛选（口径统一后的四态） -->
        <el-radio-group v-model="currentStatus" size="default">
          <el-radio-button label="待处理" value="待处理" />
          <el-radio-button label="处理中" value="处理中" />
          <el-radio-button label="已完成" value="已完成" />
          <el-radio-button label="已撤销" value="已撤销" />
        </el-radio-group>
        <el-button type="success" :icon="plusIcon" @click="openAddDialog">新增报修</el-button>
      </div>
    </div>

    <el-table :data="filteredData" v-loading="loading" border style="width: 100%">
      <el-table-column prop="id" label="单号" width="80" />
      <el-table-column prop="submitTime" label="报修时间" width="160" />
      <el-table-column prop="type" label="类型" width="100" />
      <el-table-column prop="desc" label="报修内容" show-overflow-tooltip />
      <el-table-column prop="urgency" label="紧急程度" width="100">
        <template #default="{ row }">
          <span :style="{ color: row.urgency === '紧急' ? '#f56c6c' : '#606266' }">{{ row.urgency }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="status" label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="getTagType(row.status)">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="showRepairDetail(row)">查看详情</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty
          :description="
            loadError
              ? '接口服务不可用：请确认已运行 npm run server'
              : `暂无「${currentStatus}」的报修单`
          "
        />
      </template>
    </el-table>

    <!-- =============================== -->
    <!-- 1. 报修详情弹窗 -->
    <!-- =============================== -->
    <el-dialog v-model="dialogVisible" title="报修单详情" width="550px" align-center>
      <div v-if="currentRepair" class="repair-detail">
        <h4>基础信息</h4>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="单号">#RP{{ currentRepair.id }}</el-descriptions-item>
          <el-descriptions-item label="报修人">{{ currentRepair.reporter }}</el-descriptions-item>
          <el-descriptions-item label="位置">{{ currentRepair.location }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ currentRepair.type }}</el-descriptions-item>
          <el-descriptions-item label="紧急程度">
            <span :style="{ color: currentRepair.urgency === '紧急' ? '#f56c6c' : '#606266' }">
              {{ currentRepair.urgency }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="联系电话">{{ currentRepair.phone }}</el-descriptions-item>
        </el-descriptions>

        <!-- 现场图片（当前数据均为空数组，留作扩展） -->
        <div v-if="currentRepair.images && currentRepair.images.length > 0" style="margin-top: 16px">
          <strong>现场图片：</strong>
          <div style="display: flex; gap: 8px; margin-top: 8px">
            <el-image
              v-for="(img, index) in currentRepair.images"
              :key="index"
              style="width: 80px; height: 80px; border-radius: 4px"
              :src="img"
              :preview-src-list="currentRepair.images"
              fit="cover"
            />
          </div>
        </div>

        <h4 style="margin-top: 20px">处理进度</h4>
        <!-- 状态口径统一：提交 → 待处理 → 处理中 → 完成 -->
        <el-steps :active="getStepActive(currentRepair.status)" align-center direction="vertical" style="height: 160px">
          <el-step title="提交" :description="currentRepair.submitTime" />
          <el-step title="待处理" :description="currentRepair.status === '待处理' ? '等待宿管派单' : ''" />
          <el-step title="处理中" :description="currentRepair.worker ? `师傅 ${currentRepair.worker}` : ''" />
          <el-step title="完成" :description="currentRepair.finishTime || ''" />
        </el-steps>

        <!-- 维修结果说明 -->
        <div style="margin-top: 10px; background: #f7f8fa; padding: 12px; border-radius: 6px">
          <strong>{{ currentRepair.status === '已完成' ? '维修结果说明：' : '处理说明：' }}</strong>
          <span style="color: #606266">{{ currentRepair.processNote || '暂无说明' }}</span>
        </div>

        <!-- 撤销原因展示 -->
        <div
          v-if="currentRepair.status === '已撤销'"
          style="margin-top: 16px; background: #fef0f0; padding: 12px; border-radius: 6px; border: 1px solid #fde2e2"
        >
          <p style="margin: 0; color: #f56c6c; line-height: 1.8">
            <strong>撤销时间：</strong> {{ currentRepair.cancelTime }}<br />
            <strong>撤销原因：</strong> {{ currentRepair.cancelReason }}
          </p>
        </div>

        <!-- 评价结果展示 -->
        <div
          v-if="currentRepair.rating"
          style="margin-top: 16px; background: #fdf6ec; padding: 12px; border-radius: 6px; border: 1px solid #faecd8"
        >
          <p style="margin: 0; color: #e6a23c; margin-bottom: 8px">
            <strong>用户评价：</strong>
            <el-rate v-model="currentRepair.rating" disabled show-score text-color="#ff9900" />
          </p>
          <p style="margin: 0; color: #606266; font-size: 14px">
            <strong>评价内容：</strong> {{ currentRepair.ratingComment || '用户未填写文字评价' }}
          </p>
        </div>
      </div>

      <template #footer>
        <span class="dialog-footer">
          <el-button
            v-if="currentRepair && currentRepair.status === '待处理'"
            type="danger"
            plain
            @click="handleCancelRepair"
          >
            撤销报修
          </el-button>
          <el-button
            v-if="currentRepair && currentRepair.status === '已完成' && !currentRepair.rating"
            type="warning"
            @click="openRateDialog"
          >
            满意度评价
          </el-button>
          <el-button type="primary" @click="dialogVisible = false">关闭详情</el-button>
        </span>
      </template>
    </el-dialog>

    <!-- =============================== -->
    <!-- 2. 新增报修弹窗（POST 写库） -->
    <!-- =============================== -->
    <el-dialog v-model="addDialogVisible" title="新增报修" width="500px" align-center>
      <el-form ref="addFormRef" :model="addForm" :rules="addRules" label-width="90px">
        <el-form-item label="报修类型" prop="type">
          <el-select v-model="addForm.type" placeholder="请选择" style="width: 100%">
            <el-option label="水电" value="水电" />
            <el-option label="家具" value="家具" />
            <el-option label="空调" value="空调" />
            <el-option label="门锁" value="门锁" />
            <el-option label="网络" value="网络" />
          </el-select>
        </el-form-item>
        <el-form-item label="报修位置">
          <!-- 位置自动带出所在寝室，只读（数据来自 rooms/buildings 关联） -->
          <el-input :model-value="myLocation" disabled />
        </el-form-item>
        <el-form-item label="问题描述" prop="desc">
          <el-input v-model="addForm.desc" type="textarea" :rows="3" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="紧急程度">
          <el-radio-group v-model="addForm.urgency">
            <el-radio label="一般" value="一般" />
            <el-radio label="紧急" value="紧急" />
          </el-radio-group>
        </el-form-item>
        <el-form-item label="联系人/电话">
          <el-input :model-value="myContact" disabled />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="addDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAddForm">提交报修</el-button>
      </template>
    </el-dialog>

    <!-- =============================== -->
    <!-- 3. 满意度评价弹窗（PUT 写库） -->
    <!-- =============================== -->
    <el-dialog v-model="showRateDialog" title="满意度评价" width="450px" align-center>
      <div style="text-align: center; margin-bottom: 20px">
        <p style="font-size: 16px; color: #606266; margin-bottom: 10px">请对本次维修服务进行评价</p>
        <el-rate v-model="rateForm.score" show-text :texts="['极差', '失望', '一般', '满意', '惊喜']" size="large" />
      </div>
      <el-input
        v-model="rateForm.comment"
        type="textarea"
        :rows="3"
        placeholder="请留下您的宝贵意见（选填）"
        maxlength="100"
        show-word-limit
      />
      <template #footer>
        <el-button @click="showRateDialog = false">取消</el-button>
        <el-button type="warning" @click="submitRate">提交评价</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.repair-detail {
  font-size: 14px;
  color: #333;
}

.repair-detail h4 {
  margin: 10px 0;
  color: #303133;
}
</style>
