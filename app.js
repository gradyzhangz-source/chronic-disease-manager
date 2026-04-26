const { createApp, ref, computed, onMounted, onBeforeUnmount } = Vue;

createApp({
  setup() {
    const activeTab = ref('home'); 
    const userName = ref('李建国');

    const leafletSummaries = {
      '苯磺酸氨氯地平片': {
        indication: '用于高血压、慢性稳定型心绞痛等长期控制。',
        dosage: '通常每日一次，需遵医嘱固定时间服用。',
        caution: '服药期间留意头晕、踝部水肿，起身动作放慢。',
        adverse: '常见头痛、潮红、乏力、下肢水肿等。',
        contraindication: '对二氢吡啶类药物过敏者禁用，严重低血压需谨慎。'
      },
      '盐酸二甲双胍片': {
        indication: '用于2型糖尿病血糖控制，常配合饮食和运动管理。',
        dosage: '常随餐或餐后服用以减少胃肠不适，剂量遵医嘱调整。',
        caution: '肾功能异常、造影检查前后需咨询医生是否暂停。',
        adverse: '可能出现恶心、腹胀、腹泻、食欲下降等。',
        contraindication: '严重肾功能不全、代谢性酸中毒患者禁用。'
      },
      '阿托伐他汀钙片': {
        indication: '用于高胆固醇血症、混合型高脂血症及心血管风险控制。',
        dosage: '通常每日一次，晚间或固定时间服用均可遵医嘱执行。',
        caution: '服药期间关注肌肉酸痛、乏力，定期复查肝功能和血脂。',
        adverse: '可能出现消化不适、转氨酶升高、肌痛等。',
        contraindication: '活动性肝病、妊娠期和哺乳期通常禁用。'
      }
    };

    // 示例用药计划，可按实际处方继续扩展。
    const medications = ref([
      {
        id: 1,
        name: '苯磺酸氨氯地平片',
        purpose: '高血压',
        time: '08:00',
        period: '早上',
        taken: true,
        dosage: '1片 (5mg)',
        dailyTimes: 1,
        amountPerDose: 1,
        courseDays: 28,
        startDate: '2026-04-20',
        reminderEnabled: true
      },
      {
        id: 2,
        name: '盐酸二甲双胍片',
        purpose: '糖尿病',
        time: '12:30',
        period: '中午',
        taken: false,
        dosage: '2片 (1000mg)',
        dailyTimes: 2,
        amountPerDose: 2,
        courseDays: 14,
        startDate: '2026-04-18',
        reminderEnabled: true
      },
      {
        id: 3,
        name: '阿托伐他汀钙片',
        purpose: '高血脂',
        time: '20:00',
        period: '晚上',
        taken: false,
        dosage: '1片 (20mg)',
        dailyTimes: 1,
        amountPerDose: 1,
        courseDays: 28,
        startDate: '2026-04-15',
        reminderEnabled: false
      },
    ]);

    // 药箱库存与用药计划按 medicineId 关联，用于疗程预警。
    const inventory = ref([
      { id: 1, medicineId: 1, name: '苯磺酸氨氯地平片', total: 30, remaining: 25, unit: '片', refillStep: 7 },
      { id: 2, medicineId: 2, name: '盐酸二甲双胍片', total: 60, remaining: 10, unit: '片', refillStep: 14 },
      { id: 3, medicineId: 3, name: '阿托伐他汀钙片', total: 28, remaining: 15, unit: '片', refillStep: 7 },
    ]);

    // 模拟复诊数据
    const appointments = ref([
      { 
        id: 1, 
        date: '2026-05-10 09:30', 
        doctor: '张华 (内分泌科)', 
        hospital: '市第一人民医院', 
        status: '待复诊',
        note: '注意监测空腹血糖，带上近一周的血糖记录本。'
      }
    ]);

    const selectedLeafletName = ref('苯磺酸氨氯地平片');
    const reminderPermission = ref('default');
    const notifiedSlots = new Set();

    const getMedication = (medicineId) => medications.value.find(m => m.id === medicineId);

    const dailyNeed = (item) => {
      const med = getMedication(item.medicineId);
      return med ? med.dailyTimes * med.amountPerDose : 1;
    };

    const courseNeed = (item) => {
      const med = getMedication(item.medicineId);
      return med ? dailyNeed(item) * med.courseDays : 0;
    };

    const daysLeft = (item) => {
      const need = dailyNeed(item);
      return need > 0 ? Math.floor(item.remaining / need) : 0;
    };

    const hasCourseWarning = (item) => item.remaining < courseNeed(item);

    const progressWidth = (item) => {
      if (!item.total) return '0%';
      return `${Math.min(100, Math.round((item.remaining / item.total) * 100))}%`;
    };

    // 计算待服用药物数量
    const pendingMedsCount = computed(() => {
      return medications.value.filter(m => !m.taken).length;
    });

    // 计算是否有库存预警
    const hasWarning = computed(() => {
      return inventory.value.some(hasCourseWarning);
    });

    const warningItems = computed(() => {
      return inventory.value.filter(hasCourseWarning);
    });

    const selectedLeaflet = computed(() => {
      return leafletSummaries[selectedLeafletName.value] || {};
    });

    const reminderStatusText = computed(() => {
      if (!('Notification' in window)) return '当前浏览器不支持系统通知，已使用页面内提醒';
      if (reminderPermission.value === 'granted') return '系统提醒已开启';
      if (reminderPermission.value === 'denied') return '系统提醒被浏览器阻止，已使用页面内提醒';
      return '点击开启系统提醒';
    });

    // AI 问诊相关状态
    const isChatOpen = ref(false);
    const chatMessages = ref([
      { role: 'assistant', content: '您好！我是您的专属AI医疗助手。可以咨询用药注意事项、复诊准备和库存续方建议。紧急不适请及时就医。' }
    ]);
    const chatInput = ref('');
    const isChatLoading = ref(false);

    // 简易的 Toast 提示功能
    const showToast = (msg) => {
        const toast = document.getElementById('toast');
        const toastMsg = document.getElementById('toast-msg');
        if (toast && toastMsg) {
            toastMsg.innerText = msg;
            toast.style.opacity = '1';
            setTimeout(() => {
                toast.style.opacity = '0';
            }, 3000);
        } else {
            alert(msg);
        }
    };

    const notifyMedication = (med) => {
      const title = '慢病用药提醒';
      const body = `现在是 ${med.time}，请按医嘱服用 ${med.name}：${med.dosage}`;
      showToast(body);

      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    };

    const requestReminderPermission = async () => {
      if (!('Notification' in window)) {
        showToast('当前浏览器不支持系统通知，将使用页面内提醒。');
        return;
      }

      const permission = await Notification.requestPermission();
      reminderPermission.value = permission;
      showToast(permission === 'granted' ? '服药系统提醒已开启。' : '未开启系统通知，将使用页面内提醒。');
    };

    const checkMedicationReminders = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const todayKey = now.toISOString().slice(0, 10);
      const currentTime = `${hh}:${mm}`;

      medications.value.forEach((med) => {
        const slotKey = `${todayKey}-${med.id}-${med.time}`;
        if (med.reminderEnabled && !med.taken && med.time === currentTime && !notifiedSlots.has(slotKey)) {
          notifiedSlots.add(slotKey);
          notifyMedication(med);
        }
      });
    };

    // 标记服药
    const markTaken = (id) => {
      const med = medications.value.find(m => m.id === id);
      if (med) {
        const nextTaken = !med.taken;
        med.taken = nextTaken;
        if (nextTaken) {
          const item = inventory.value.find(i => i.medicineId === med.id);
          if (item) {
            item.remaining = Math.max(0, item.remaining - med.amountPerDose);
          }
          showToast(`已记录服用：${med.name}，库存已同步扣减。`);
        } else {
          showToast(`已撤销服用记录：${med.name}`);
        }
      }
    };

    const adjustInventory = (id, delta) => {
      const item = inventory.value.find(i => i.id === id);
      if (!item) return;
      item.remaining = Math.max(0, item.remaining + delta);
      item.total = Math.max(item.total, item.remaining);
      showToast(`${item.name} 当前剩余 ${item.remaining}${item.unit}`);
    };

    // 一键续方
    const renewPrescription = (medName) => {
      showToast(`正在为您跳转至【${medName}】的一键续方页面...`);
    };

    // 补充库存
    const buyMedicine = (item) => {
      adjustInventory(item.id, item.refillStep);
      showToast(`已为【${item.name}】补充 ${item.refillStep}${item.unit}，请以实际购药入库为准。`);
    };

    // 预约问诊 (打开AI问诊界面)
    const bookConsultation = () => {
      isChatOpen.value = true;
    };

    const closeChat = () => {
      isChatOpen.value = false;
    };

    const scrollToBottom = () => {
      setTimeout(() => {
        const chatContainer = document.getElementById('chat-messages-container');
        if (chatContainer) {
          chatContainer.scrollTop = chatContainer.scrollHeight;
        }
      }, 50);
    };

    const sendMessage = async () => {
      if (!chatInput.value.trim() || isChatLoading.value) return;
      
      const userMessage = chatInput.value.trim();
      chatMessages.value.push({ role: 'user', content: userMessage });
      chatInput.value = '';
      isChatLoading.value = true;
      scrollToBottom();

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            messages: chatMessages.value.map(m => ({ role: m.role, content: m.content })),
            context: {
              medications: medications.value.map(m => ({
                name: m.name,
                purpose: m.purpose,
                time: m.time,
                dosage: m.dosage,
                taken: m.taken
              })),
              inventory: inventory.value.map(i => ({
                name: i.name,
                remaining: i.remaining,
                unit: i.unit,
                daysLeft: daysLeft(i),
                courseNeed: courseNeed(i),
                warning: hasCourseWarning(i)
              }))
            }
          })
        });

        if (!response.ok) {
          throw new Error('网络请求失败');
        }

        const data = await response.json();
        chatMessages.value.push({ role: 'assistant', content: data.reply });
      } catch (error) {
        console.error(error);
        chatMessages.value.push({ role: 'assistant', content: '抱歉，健康问答服务暂时不可用。请稍后再试；如有胸痛、低血糖昏迷、呼吸困难等急症，请立即就医。' });
      } finally {
        isChatLoading.value = false;
        scrollToBottom();
      }
    };

    // 获取格式化后的今天日期
    const today = new Date();
    const options = { month: 'long', day: 'numeric', weekday: 'long' };
    const todayDate = today.toLocaleDateString('zh-CN', options);
    let reminderTimer = null;

    onMounted(() => {
      if ('Notification' in window) {
        reminderPermission.value = Notification.permission;
      }
      checkMedicationReminders();
      reminderTimer = setInterval(checkMedicationReminders, 30000);
    });

    onBeforeUnmount(() => {
      if (reminderTimer) {
        clearInterval(reminderTimer);
      }
    });

    return {
      activeTab,
      userName,
      medications,
      inventory,
      appointments,
      selectedLeafletName,
      selectedLeaflet,
      leafletSummaries,
      warningItems,
      reminderStatusText,
      pendingMedsCount,
      hasWarning,
      isChatOpen,
      chatMessages,
      chatInput,
      isChatLoading,
      dailyNeed,
      courseNeed,
      daysLeft,
      hasCourseWarning,
      progressWidth,
      markTaken,
      adjustInventory,
      renewPrescription,
      buyMedicine,
      requestReminderPermission,
      bookConsultation,
      closeChat,
      sendMessage,
      todayDate
    };
  }
}).mount('#app');
