class SelfControlPopup {
    constructor() {
        this.currentLanguage = 'zh_CN';
        this.currentRuleElement = null;
        this.exportData = null;
        this.selectedFile = null;
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadSettings();
        this.updateUIForLanguage();
    }

    // 在设置页面中添加时长统计显示
    addDurationStats() {
        const statsHTML = `
            <section class="stats-section">
                <div class="section-header">
                    <h3>今日使用统计</h3>
                    <button class="btn-secondary" id="refreshStats">刷新</button>
                </div>
                <div class="stats-list" id="statsList">
                    <div class="stats-item">
                        <span class="stats-label">加载中...</span>
                    </div>
                </div>
            </section>
        `;

        // 添加到清空数据部分之前
        const clearDataSection = document.querySelector('.clear-data-section');
        if (clearDataSection) {
            clearDataSection.insertAdjacentHTML('beforebegin', statsHTML);
        }
    }

    // 获取统计数据的消息处理
    async getStats() {
        try {
            const response = await new Promise((resolve) => {
                chrome.runtime.sendMessage({action: 'getStats'}, resolve);
            });

            this.updateStatsDisplay(response.stats);
        } catch (error) {
            console.error('获取统计失败:', error);
        }
    }

    bindEvents() {

        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('save-btn')) {
                this.saveSingleRule(e.target.closest('.rule-card'));
            }
            // 其他按钮事件...
        });

        // 赞助按钮事件
        document.getElementById('supportBtn').addEventListener('click', () => {
            this.showDonationModal();
        });

        // 捐赠模态框事件
        document.querySelector('#donationModal .close-btn').addEventListener('click', () => this.closeDonationModal());
        document.getElementById('donation-modal-close').addEventListener('click', () => this.closeDonationModal());

        // 捐赠标签切换
        document.querySelectorAll('.donation-tab').forEach(tab => {
            tab.addEventListener('click', (e) => this.switchDonationTab(e.target.closest('.donation-tab')));
        });

        // 复制BTC地址
        document.querySelector('.copy-address-btn').addEventListener('click', (e) => {
            const address = e.target.closest('.copy-address-btn').dataset.address;
            this.copyToClipboard(address);
        });


        // 标签切换
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.switchTab(e.target));
        });

        // 清空数据按钮
        document.getElementById('clearDataBtn').addEventListener('click', () => this.clearAccessData());


        // 语言切换
        document.getElementById('langZh').addEventListener('click', () => this.switchLanguage('zh_CN'));
        document.getElementById('langEn').addEventListener('click', () => this.switchLanguage('en'));

        // 添加规则按钮
        document.querySelectorAll('.add-rule-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.addRule(e.target.closest('.tab-pane').id));
        });

        // 添加提醒按钮
        document.querySelector('.add-message-btn').addEventListener('click', () => this.addReminder());

        // 规则操作按钮
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('export-btn')) {
                this.exportRule(e.target.closest('.rule-card'));
            } else if (e.target.classList.contains('import-btn')) {
                this.importRule(e.target.closest('.rule-card'));
            } else if (e.target.classList.contains('delete-btn')) {
                this.deleteRule(e.target.closest('.rule-card'));
            } else if (e.target.classList.contains('delete-reminder-btn')) {
                this.deleteReminder(e.target.closest('.reminder-item'));
            } else if (e.target.classList.contains('fetch-holiday-btn')) {
                this.fetchHolidayDates(e.target.closest('.rule-card'));
            }
        });
        // 导出模态框事件
        document.querySelector('#exportModal .close-btn').addEventListener('click', () => this.closeExportModal());
        document.getElementById('export-modal-close').addEventListener('click', () => this.closeExportModal());
        document.getElementById('export-modal-copy').addEventListener('click', () => this.copyExportData());
        document.getElementById('export-modal-download').addEventListener('click', () => this.downloadExportFile());

        // 导入模态框事件
        document.querySelector('#importModal .close-btn').addEventListener('click', () => this.closeImportModal());
        document.getElementById('import-modal-cancel').addEventListener('click', () => this.closeImportModal());
        document.getElementById('import-modal-confirm').addEventListener('click', () => this.confirmImport());

        // 导入选项标签切换
        document.querySelectorAll('#importModal .option-tab').forEach(tab => {
            tab.addEventListener('click', (e) => this.switchOptionTab(e.target));
        });

        // 文件上传事件
        document.getElementById('fileUploadArea').addEventListener('click', () => {
            document.getElementById('fileInput').click();
        });

        document.getElementById('fileInput').addEventListener('change', (e) => {
            this.handleFileSelect(e.target.files);
        });

        // 拖拽事件
        const uploadArea = document.getElementById('fileUploadArea');
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.classList.add('drag-over');
        });

        uploadArea.addEventListener('dragleave', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('drag-over');
        });

        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('drag-over');
            this.handleFileSelect(e.dataTransfer.files);
        });

        // 保存设置
        document.addEventListener('input', () => this.debounceSave());
        document.addEventListener('change', () => this.debounceSave());
    }
    // 添加保存单个规则的方法
    async saveSingleRule(ruleElement) {
        const saveBtn = ruleElement.querySelector('.save-btn');
        const originalText = saveBtn.textContent;

        try {
            // 显示保存中状态
            saveBtn.classList.add('saving');
            saveBtn.textContent = this.currentLanguage === 'zh_CN' ? '保存中' : 'Saving';
            saveBtn.disabled = true;

            // 获取当前规则数据
            const ruleData = this.getRuleData(ruleElement);

            // 保存到存储
            await this.saveSettings();

            // 显示成功提示
            this.showNotification(
                this.currentLanguage === 'zh_CN' ? '规则保存成功' : 'Rule saved successfully',
                'success'
            );

        } catch (error) {
            console.error('保存规则失败:', error);
            this.showNotification(
                this.currentLanguage === 'zh_CN' ? '保存失败' : 'Save failed',
                'error'
            );
        } finally {
            // 恢复按钮状态
            saveBtn.classList.remove('saving');
            saveBtn.textContent = originalText;
            saveBtn.disabled = false;
        }
    }

    switchOptionTab(clickedTab) {
        document.querySelectorAll('.option-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.option-section').forEach(section => section.classList.remove('active'));

        clickedTab.classList.add('active');
        const optionType = clickedTab.dataset.option;
        document.querySelector(`.${optionType}-input-section`).classList.add('active');
    }
    handleFileSelect(files) {
        if (files.length === 0) return;

        const file = files[0];
        if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
            this.showNotification('请选择JSON文件', 'error');
            return;
        }

        this.selectedFile = file;
        document.getElementById('fileName').textContent = file.name;

        // 读取文件内容
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const content = e.target.result;
                document.getElementById('modal-textarea').value = content;
            } catch (error) {
                this.showNotification('读取文件失败', 'error');
            }
        };
        reader.readAsText(file);
    }

    exportRule(ruleElement) {
        const t = this.getTranslations()[this.currentLanguage];
        this.exportData = this.getRuleData(ruleElement);
        this.currentRuleElement = ruleElement;

        const jsonString = JSON.stringify(this.exportData, null, 2);
        document.getElementById('export-textarea').value = jsonString;
        document.getElementById('export-modal-title').textContent = t.exportTitle;

        this.showExportModal();
    }

    importRule(ruleElement) {
        const t = this.getTranslations()[this.currentLanguage];
        this.currentRuleElement = ruleElement;
        this.selectedFile = null;

        // 重置导入界面
        document.getElementById('import-textarea').value = '';
        document.getElementById('fileName').textContent = t.noFileSelected;
        document.getElementById('fileInput').value = '';

        document.getElementById('import-modal-title').textContent = t.importTitle;
        this.showImportModal();
    }

    showExportModal() {
        document.getElementById('exportModal').style.display = 'block';
    }

    showImportModal() {
        document.getElementById('importModal').style.display = 'block';

        // 重置选项标签状态
        document.querySelectorAll('#importModal .option-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('#importModal .option-section').forEach(section => section.classList.remove('active'));
        document.querySelector('#importModal .option-tab[data-option="text"]').classList.add('active');
        document.querySelector('#importModal .text-input-section').classList.add('active');
    }

    closeExportModal() {
        document.getElementById('exportModal').style.display = 'none';
        this.exportData = null;
        this.currentRuleElement = null;
    }

    closeImportModal() {
        document.getElementById('importModal').style.display = 'none';
        this.selectedFile = null;
        this.currentRuleElement = null;
    }

    switchOptionTab(clickedTab) {
        const modal = clickedTab.closest('.modal');
        modal.querySelectorAll('.option-tab').forEach(tab => tab.classList.remove('active'));
        modal.querySelectorAll('.option-section').forEach(section => section.classList.remove('active'));

        clickedTab.classList.add('active');
        const optionType = clickedTab.dataset.option;
        modal.querySelector(`.${optionType}-input-section`).classList.add('active');
    }

    handleFileSelect(files) {
        if (files.length === 0) return;

        const file = files[0];
        if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
            this.showNotification('请选择JSON文件', 'error');
            return;
        }

        this.selectedFile = file;
        const t = this.getTranslations()[this.currentLanguage];
        document.getElementById('fileName').textContent = file.name;

        // 读取文件内容
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const content = e.target.result;
                document.getElementById('import-textarea').value = content;
            } catch (error) {
                this.showNotification(t.fileReadError, 'error');
            }
        };
        reader.readAsText(file);
    }

    copyExportData() {
        const textarea = document.getElementById('export-textarea');
        textarea.select();
        document.execCommand('copy');

        const t = this.getTranslations()[this.currentLanguage];
        this.showNotification(t.copySuccess, 'success');
    }

    downloadExportFile() {
        if (!this.exportData) return;

        const ruleName = this.exportData.name || 'rule';
        const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const filename = `${ruleName}_${timestamp}.json`;

        const blob = new Blob([JSON.stringify(this.exportData, null, 2)], {
            type: 'application/json;charset=utf-8'
        });

        const url = URL.createObjectURL(blob);
        const downloadLink = document.getElementById('downloadLink');
        downloadLink.href = url;
        downloadLink.download = filename;
        downloadLink.click();

        URL.revokeObjectURL(url);

        const t = this.getTranslations()[this.currentLanguage];
        this.showNotification(t.downloadSuccess, 'success');
        this.closeExportModal();
    }

    confirmImport() {
        const t = this.getTranslations()[this.currentLanguage];
        const text = document.getElementById('import-textarea').value;

        if (!text.trim()) {
            this.showNotification(t.noImportData, 'error');
            return;
        }

        try {
            const ruleData = JSON.parse(text);
            this.setRuleData(this.currentRuleElement, ruleData);
            this.saveSettings();
            this.closeImportModal();
            this.showNotification(t.importSuccess, 'success');
        } catch (e) {
            this.showNotification(t.importError, 'error');
        }
    }


    switchTab(clickedTab) {
        // 更新活跃标签
        document.querySelectorAll('.tab-btn').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));

        clickedTab.classList.add('active');
        document.getElementById(clickedTab.dataset.tab).classList.add('active');
    }

    switchLanguage(lang) {
        this.currentLanguage = lang;
        document.querySelectorAll('.lang-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(`lang${lang === 'zh_CN' ? 'Zh' : 'En'}`).classList.add('active');
        this.updateUIForLanguage();
        this.saveSettings();
    }
    updateUIForLanguage() {
        const translations = this.getTranslations();
        const t = translations[this.currentLanguage];

        // 更新赞助按钮文字
        const supportBtn = document.getElementById('supportBtn');
        if (supportBtn) supportBtn.textContent = t.supportAuthor;

        // 更新导出模态框
        const exportPreviewLabel = document.querySelector('.export-preview label');
        if (exportPreviewLabel) exportPreviewLabel.textContent = t.exportPreview;

        document.getElementById('export-modal-copy').textContent = t.copyToClipboard;
        document.getElementById('export-modal-download').textContent = t.downloadJSON;
        document.getElementById('export-modal-close').textContent = t.close;

        // 更新导入模态框
        document.getElementById('import-modal-cancel').textContent = t.cancel;
        document.getElementById('import-modal-confirm').textContent = t.confirmImport;

        // 更新选项标签
        const textTab = document.querySelector('#importModal .option-tab[data-option="text"]');
        const fileTab = document.querySelector('#importModal .option-tab[data-option="file"]');
        if (textTab) textTab.textContent = t.textInput;
        if (fileTab) fileTab.textContent = t.fileImport;

        // 更新文件上传区域
        const uploadText = document.querySelector('.upload-text');
        if (uploadText) uploadText.textContent = t.selectFile;

        const fileName = document.getElementById('fileName');
        if (fileName && fileName.textContent === '未选择文件') {
            fileName.textContent = t.noFileSelected;
        }

        // 更新文本区域占位符
        const exportTextarea = document.getElementById('export-textarea');
        if (exportTextarea) {
            exportTextarea.placeholder = this.currentLanguage === 'zh_CN' ?
                '导出的规则数据将显示在这里...' : 'Exported rule data will appear here...';
        }

        const importTextarea = document.getElementById('import-textarea');
        if (importTextarea) {
            importTextarea.placeholder = this.currentLanguage === 'zh_CN' ?
                '粘贴JSON数据...' : 'Paste JSON data...';
        }





        // 更新页面标题
        document.title = t.appName;

        // 更新主标题
        const mainTitle = document.querySelector('.title');
        if (mainTitle) mainTitle.textContent = t.appName;

        // 更新标签页按钮
        document.querySelector('[data-tab="general"]').textContent = t.generalSettings;
        document.querySelector('[data-tab="daily"]').textContent = t.dailySettings;
        document.querySelector('[data-tab="holiday"]').textContent = t.holidaySettings;

        // 更新通用配置标题
        const generalTitle = document.querySelector('#general .rule-card h3');
        if (generalTitle) generalTitle.textContent = t.generalRule;

        // 更新日常配置标题
        const dailyTitle = document.querySelector('#daily .section-header h3');
        if (dailyTitle) dailyTitle.textContent = t.dailyRules;

        // 更新节日配置标题
        const holidayTitle = document.querySelector('#holiday .section-header h3');
        if (holidayTitle) holidayTitle.textContent = t.holidayRules;

        // 更新添加规则按钮
        document.querySelectorAll('.add-rule-btn').forEach(btn => {
            btn.textContent = t.addRule;
        });

        // 更新提醒文字配置标题
        const remindersTitle = document.querySelector('.reminders-section .section-header h3');
        if (remindersTitle) remindersTitle.textContent = t.reminderMessages;

        // 更新添加提醒按钮
        document.querySelector('.add-message-btn').textContent = t.addMessage;

        // 更新所有规则卡片中的标签和按钮
        document.querySelectorAll('.rule-card').forEach(ruleCard => {
            this.updateRuleCardLanguage(ruleCard, t);
        });


        // 更新提醒输入框占位符
        document.querySelectorAll('.reminder-input').forEach(input => {
            if (!input.value) {
                input.placeholder = t.reminderPlaceholder;
            }
        });

        // 更新清空数据部分
        const dataManagementTitle = document.querySelector('.clear-data-section .section-header h3');
        if (dataManagementTitle) dataManagementTitle.textContent = t.dataManagement;

        const clearDataBtn = document.getElementById('clearDataBtn');
        if (clearDataBtn) clearDataBtn.textContent = t.clearDataBtn;

        const clearDataInfo = document.querySelector('.clear-data-info p');
        if (clearDataInfo) clearDataInfo.textContent = t.clearDataInfo;
    }
// 添加清空访问数据的方法
    async clearAccessData() {
        const t = this.getTranslations()[this.currentLanguage];
        const btn = document.getElementById('clearDataBtn');
        const originalText = btn.textContent;

        try {
            // 禁用按钮并显示加载状态
            btn.disabled = true;
            btn.textContent = t.clearingData;

            // 发送消息给背景脚本清空数据
            const response = await new Promise((resolve) => {
                chrome.runtime.sendMessage({ action: 'clearAccessData' }, (response) => {
                    resolve(response);
                });
            });

            if (response && response.success) {
                // 显示成功提示
                this.showNotification(t.clearDataSuccess, 'success');
            } else {
                throw new Error('Clear data failed');
            }

        } catch (error) {
            console.error('清空数据失败:', error);
            this.showNotification(t.clearDataError, 'error');
        } finally {
            // 恢复按钮状态
            btn.disabled = false;
            btn.textContent = originalText;
        }
    }

    // 添加通知显示方法
    showNotification(message, type = 'info') {
        // 移除现有的通知
        const existingNotification = document.querySelector('.notification');
        if (existingNotification) {
            existingNotification.remove();
        }

        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span class="notification-message">${message}</span>
                <button class="notification-close">&times;</button>
            </div>
        `;

        // 添加样式
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${type === 'success' ? '#d4edda' : type === 'error' ? '#f8d7da' : '#d1ecf1'};
            color: ${type === 'success' ? '#155724' : type === 'error' ? '#721c24' : '#0c5460'};
            border: 1px solid ${type === 'success' ? '#c3e6cb' : type === 'error' ? '#f5c6cb' : '#bee5eb'};
            border-radius: 8px;
            padding: 12px 16px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
            z-index: 10000;
            max-width: 300px;
            animation: slideIn 0.3s ease;
        `;

        notification.querySelector('.notification-content').style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        `;

        notification.querySelector('.notification-close').style.cssText = `
            background: none;
            border: none;
            font-size: 18px;
            cursor: pointer;
            color: inherit;
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        document.body.appendChild(notification);

        // 添加关闭事件
        notification.querySelector('.notification-close').addEventListener('click', () => {
            notification.remove();
        });

        // 3秒后自动消失
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 3000);

        // 添加动画样式
        if (!document.querySelector('#notification-styles')) {
            const style = document.createElement('style');
            style.id = 'notification-styles';
            style.textContent = `
                @keyframes slideIn {
                    from {
                        transform: translateX(100%);
                        opacity: 0;
                    }
                    to {
                        transform: translateX(0);
                        opacity: 1;
                    }
                }
            `;
            document.head.appendChild(style);
        }
    }

    updateRuleCardLanguage(ruleCard, t) {

        // 更新保存按钮
        const saveBtn = ruleCard.querySelector('.save-btn');
        if (saveBtn) saveBtn.textContent = t.save;

        // 更新规则名称输入框占位符
        const nameInput = ruleCard.querySelector('.rule-name-input');
        if (nameInput && !nameInput.value) {
            nameInput.placeholder = t.ruleName;
        }

        // 更新网站列表标签和占位符
        const websitesLabel = ruleCard.querySelector('.form-group label');
        if (websitesLabel && (websitesLabel.textContent.includes('网站列表') || websitesLabel.textContent.includes('Websites'))) {
            websitesLabel.textContent = t.websites;
        }
        const websitesInput = ruleCard.querySelector('.websites-input');
        if (websitesInput && !websitesInput.value) {
            websitesInput.placeholder = t.websitesPlaceholder;
        }

        // 更新时间窗口标签和静态文字
        const timeLabels = ruleCard.querySelectorAll('.form-group label');
        timeLabels.forEach(label => {
            if (label.textContent.includes('时间窗口') || label.textContent.includes('Time Window')) {
                label.textContent = t.timeWindow;
            } else if (label.textContent.includes('访问频次') || label.textContent.includes('Access Frequency')) {
                label.textContent = t.accessFrequency;
            } else if (label.textContent.includes('每日时长') || label.textContent.includes('Daily Duration')) {
                label.textContent = t.dailyDuration;
            } else if (label.textContent.includes('生效日期') || label.textContent.includes('Active Days')) {
                label.textContent = t.weekdaysLabel;
            }
        });

        // 更新"至"文字
        const timeToSpan = ruleCard.querySelector('.time-inputs span');
        if (timeToSpan && (timeToSpan.textContent === '至' || timeToSpan.textContent === 'to')) {
            timeToSpan.textContent = t.timeTo;
        }

        // 更新"次/小时"文字
        const frequencySpan = ruleCard.querySelector('.frequency-input span');
        if (frequencySpan && (frequencySpan.textContent === '次/小时' || frequencySpan.textContent.includes('hour'))) {
            frequencySpan.textContent = t.perHour;
        }

        // 更新"分钟"文字
        const durationSpan = ruleCard.querySelector('.duration-input span');
        if (durationSpan && (durationSpan.textContent === '分钟' || durationSpan.textContent.includes('min'))) {
            durationSpan.textContent = t.minutes;
        }

        // 更新星期标签
        const weekdays = ruleCard.querySelectorAll('.weekdays label');
        if (weekdays.length > 0) {
            const weekdayTranslations = t.weekdays;
            weekdays.forEach((label, index) => {
                const checkbox = label.querySelector('input');
                const dayIndex = parseInt(checkbox.value);
                const isChecked = checkbox.checked;
                label.innerHTML = `<input type="checkbox" name="weekday" value="${dayIndex}" ${isChecked ? 'checked' : ''}> ${weekdayTranslations[dayIndex]}`;
            });
        }

        // 更新日期范围标签
        const dateLabels = ruleCard.querySelectorAll('.date-range-selector .form-group label');
        dateLabels.forEach((label, index) => {
            if (index === 0) {
                label.textContent = t.dateStart;
            } else {
                label.textContent = t.dateEnd;
            }
        });

        // 更新获取节假日按钮
        const holidayBtn = ruleCard.querySelector('.fetch-holiday-btn');
        if (holidayBtn) {
            holidayBtn.textContent = t.fetchHolidays;
        }

        // 更新操作按钮
        const importBtn = ruleCard.querySelector('.import-btn');
        if (importBtn) importBtn.textContent = t.import;
        const exportBtn = ruleCard.querySelector('.export-btn');
        if (exportBtn) exportBtn.textContent = t.export;
        const deleteBtn = ruleCard.querySelector('.delete-btn');
        if (deleteBtn) deleteBtn.textContent = t.delete;
    }








    showDonationModal() {
        document.getElementById('donationModal').style.display = 'block';
        this.updateDonationModalLanguage();
    }

    closeDonationModal() {
        document.getElementById('donationModal').style.display = 'none';
    }

    switchDonationTab(clickedTab) {
        // 更新标签状态
        document.querySelectorAll('.donation-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.donation-method').forEach(method => method.classList.remove('active'));

        clickedTab.classList.add('active');
        const method = clickedTab.dataset.method;
        document.getElementById(`${method}-content`).classList.add('active');
    }

    copyToClipboard(text) {
        navigator.clipboard.writeText(text).then(() => {
            const t = this.getTranslations()[this.currentLanguage];
            this.showNotification(t.copySuccess, 'success');
        }).catch(err => {
            console.error('复制失败:', err);
            const t = this.getTranslations()[this.currentLanguage];
            this.showNotification(t.copyError, 'error');
        });
    }

    updateDonationModalLanguage() {
        const t = this.getTranslations()[this.currentLanguage];

        // 更新模态框标题
        document.getElementById('donation-modal-title').textContent = t.supportAuthor;

        // 更新描述文字
        document.getElementById('donation-description').textContent = t.donationDescription;

        // 更新标签文字
        document.querySelectorAll('.donation-tab').forEach(tab => {
            const method = tab.dataset.method;
            const textElement = tab.querySelector('.donation-text');

            switch(method) {
                case 'paypal':
                    textElement.textContent = t.paypal;
                    break;
                case 'wechat':
                    textElement.textContent = t.wechat;
                    break;
                case 'btc':
                    textElement.textContent = t.bitcoin;
                    break;
            }
        });

        // 更新内容区域文字
        this.updateDonationContentLanguage();
    }

    updateDonationContentLanguage() {
        const t = this.getTranslations()[this.currentLanguage];

        // PayPal 内容
        const paypalDesc = document.querySelector('#paypal-content .method-description p');
        const paypalNote = document.querySelector('#paypal-content .method-note p');
        const paypalBtn = document.querySelector('#paypal-content .donation-action-btn span');

        if (paypalDesc) paypalDesc.textContent = t.paypalDescription;
        if (paypalNote) paypalNote.textContent = t.paypalNote;
        if (paypalBtn) paypalBtn.textContent = t.goToPayPal;

        // 微信内容
        const wechatDesc = document.querySelector('#wechat-content .method-description p');
        const wechatNote = document.querySelector('#wechat-content .method-note p');
        const wechatPlaceholder = document.querySelector('#wechat-content .qrcode-placeholder span');

        if (wechatDesc) wechatDesc.textContent = t.wechatDescription;
        if (wechatNote) wechatNote.textContent = t.wechatNote;
        if (wechatPlaceholder) wechatPlaceholder.textContent = t.wechatQRCode;

        // BTC 内容
        const btcDesc = document.querySelector('#btc-content .method-description p');
        const btcNote = document.querySelector('#btc-content .method-note p');
        const btcBtn = document.querySelector('#btc-content .copy-address-btn span');

        if (btcDesc) btcDesc.textContent = t.bitcoinDescription;
        if (btcNote) btcNote.textContent = t.bitcoinNote;
        if (btcBtn) btcBtn.textContent = t.copyAddress;

        // 关闭按钮
        document.getElementById('donation-modal-close').textContent = t.close;
    }



    getTranslations() {
        return {
            zh_CN: {
                save: '保存',
                saving: '保存中',
                saveSuccess: '规则保存成功',
                saveError: '保存失败',
                appName: '避错',
                appDescription: "如果我知道会死在哪里，那么我一辈子都不会去到那里",
                generalSettings: '通用配置',
                dailySettings: '日常配置',
                holidaySettings: '节日配置',
                generalRule: '通用规则',
                dailyRules: '日常规则配置',
                holidayRules: '节日规则配置',
                addRule: '添加规则',
                ruleName: '规则名称',
                websites: '网站列表',
                websitesPlaceholder: '每行一个网站，支持通配符\n例如: *.youtube.com\n*.tiktok.com',
                timeWindow: '时间窗口',
                timeTo: '至',
                accessFrequency: '访问频次',
                perHour: '次/小时',
                dailyDuration: '每日时长',
                minutes: '分钟',
                reminderMessages: '提醒文字配置',
                addMessage: '添加提醒',
                reminderPlaceholder: '输入提醒文字',
                import: '导入',
                export: '导出',
                save: '保存',
                cancel: '取消',
                confirm: '确认',
                delete: '删除',
                weekdaysLabel: '生效日期',
                weekdays: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
                dateStart: '开始日期',
                dateEnd: '结束日期',
                fetchHolidays: '获取节假日',
                exportTitle: '导出规则',
                importTitle: '导入规则',
                importError: '导入失败：JSON格式错误',
                deleteConfirm: '确定要删除这个规则吗？',
                deleteReminderConfirm: '确定要删除这个提醒吗？',
                fetchingHolidays: '获取',
                yearHolidays: '年节假日信息',
                dataManagement: '访问数据管理',
                clearDataBtn: '一键清空当日访问数据',
                clearDataInfo: '清空后所有受限网站的访问计数将归零，重新开始统计',
                clearDataSuccess: '访问数据已清空',
                clearDataError: '清空数据失败',
                clearingData: '清空中...',
                textInput: '文本输入',
                fileImport: '文件导入',
                selectFile: '点击选择文件或拖拽文件到这里',
                noFileSelected: '未选择文件',
                downloadSuccess: '文件下载成功',
                copySuccess: '已复制到剪贴板',
                importSuccess: '导入成功',
                noImportData: '请输入或选择要导入的数据',
                fileReadError: '读取文件失败',
                invalidFile: '请选择JSON文件',
                exportPreview: '规则数据预览：',
                copyToClipboard: '复制到剪贴板',
                downloadJSON: '下载JSON文件',
                close: '关闭',
                confirmImport: '确认导入',

                supportAuthor: '赞助作者',
                donationDescription: '感谢您使用避错插件！您的支持将帮助我们持续改进和更新。',
                paypal: 'PayPal',
                wechat: '微信',
                bitcoin: 'Bitcoin',
                paypalDescription: '通过 PayPal 支持开发',
                paypalNote: '点击上方按钮跳转到 PayPal 进行捐赠',
                goToPayPal: '前往 PayPal',
                wechatDescription: '微信扫码支持',
                wechatNote: '使用微信扫一扫完成捐赠',
                wechatQRCode: '微信收款码',
                bitcoinDescription: '比特币地址',
                bitcoinNote: '复制上方地址到您的比特币钱包',
                copyAddress: '复制地址',
                copyError: '复制失败，请手动复制',
                close: '关闭'
            },
            en: {
                save: 'Save',
                saving: 'Saving',
                saveSuccess: 'Rule saved successfully',
                saveError: 'Save failed',
                appName: 'AvoidWrong',
                appDescription: "If I know where I'm going to die, I would never go there",
                generalSettings: 'General Settings',
                dailySettings: 'Daily Settings',
                holidaySettings: 'Holiday Settings',
                generalRule: 'General Rule',
                dailyRules: 'Daily Rules',
                holidayRules: 'Holiday Rules',
                addRule: 'Add Rule',
                ruleName: 'Rule Name',
                websites: 'Websites',
                websitesPlaceholder: 'One website per line, supports wildcards\nExample: *.youtube.com\n*.tiktok.com',
                timeWindow: 'Time Window',
                timeTo: 'to',
                accessFrequency: 'Access Frequency',
                perHour: '/hour',
                dailyDuration: 'Daily Duration',
                minutes: 'minutes',
                reminderMessages: 'Reminder Messages',
                addMessage: 'Add Message',
                reminderPlaceholder: 'Enter reminder text',
                import: 'Import',
                export: 'Export',
                save: 'Save',
                cancel: 'Cancel',
                confirm: 'Confirm',
                delete: 'Delete',
                weekdaysLabel: 'Active Days',
                weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
                dateStart: 'Start Date',
                dateEnd: 'End Date',
                fetchHolidays: 'Fetch Holidays',
                exportTitle: 'Export Rule',
                importTitle: 'Import Rule',
                importError: 'Import failed: JSON format error',
                deleteConfirm: 'Are you sure you want to delete this rule?',
                deleteReminderConfirm: 'Are you sure you want to delete this reminder?',
                fetchingHolidays: 'Fetching',
                yearHolidays: 'year holidays information',
                dataManagement: 'Access Data Management',
                clearDataBtn: 'Clear Today\'s Access Data',
                clearDataInfo: 'After clearing, all restricted website access counts will be reset to zero and counting will restart',
                clearDataSuccess: 'Access data cleared successfully',
                clearDataError: 'Failed to clear data',
                clearingData: 'Clearing...',
                textInput: 'Text Input',
                fileImport: 'File Import',
                selectFile: 'Click to select file or drag file here',
                noFileSelected: 'No file selected',
                downloadSuccess: 'File downloaded successfully',
                copySuccess: 'Copied to clipboard',
                importSuccess: 'Import successful',
                noImportData: 'Please enter or select data to import',
                fileReadError: 'Failed to read file',
                invalidFile: 'Please select a JSON file',
                exportPreview: 'Rule Data Preview:',
                copyToClipboard: 'Copy to Clipboard',
                downloadJSON: 'Download JSON File',
                close: 'Close',
                confirmImport: 'Confirm Import',

                supportAuthor: 'Support Author',
                donationDescription: 'Thank you for using AvoidWrong! Your support helps us continue improving and updating.',
                paypal: 'PayPal',
                wechat: 'WeChat',
                bitcoin: 'Bitcoin',
                paypalDescription: 'Support development via PayPal',
                paypalNote: 'Click the button above to go to PayPal for donation',
                goToPayPal: 'Go to PayPal',
                wechatDescription: 'Scan with WeChat to support',
                wechatNote: 'Use WeChat Scan to complete donation',
                wechatQRCode: 'WeChat QR Code',
                bitcoinDescription: 'Bitcoin Address',
                bitcoinNote: 'Copy the address above to your Bitcoin wallet',
                copyAddress: 'Copy Address',
                copyError: 'Copy failed, please copy manually',
                close: 'Close'
            }
        };
    }


    addRule(type) {
        const template = document.getElementById('rule-template');
        const clone = template.content.cloneNode(true);
        const ruleElement = clone.querySelector('.rule-card');

        // 设置规则类型特定的显示
        if (type === 'daily') {
            ruleElement.querySelector('.daily-only').style.display = 'block';
            ruleElement.querySelector('.holiday-only').style.display = 'none';
        } else if (type === 'holiday') {
            ruleElement.querySelector('.daily-only').style.display = 'none';
            ruleElement.querySelector('.holiday-only').style.display = 'block';
        }

        const container = document.getElementById(`${type}-rules`);
        container.appendChild(ruleElement);

        // 更新新添加规则的文字
        const translations = this.getTranslations();
        this.updateRuleCardLanguage(ruleElement, translations[this.currentLanguage]);

        // 触发保存
        this.saveSettings();
    }

    deleteRule(ruleElement) {
        const t = this.getTranslations()[this.currentLanguage];
        if (confirm(t.deleteConfirm || '确定要删除这个规则吗？')) {
            ruleElement.remove();
            this.saveSettings();
        }
    }

    getRuleData(ruleElement) {
        const type = ruleElement.closest('.tab-pane').id;

        return {
            name: ruleElement.querySelector('.rule-name-input')?.value || '',
            websites: ruleElement.querySelector('.websites-input').value.split('\n').filter(s => s.trim()),
            timeStart: ruleElement.querySelector('.time-start').value,
            timeEnd: ruleElement.querySelector('.time-end').value,
            frequency: parseInt(ruleElement.querySelector('.frequency').value) || 0,
            duration: parseInt(ruleElement.querySelector('.duration').value) || 60,
            weekdays: type === 'daily' ?
                Array.from(ruleElement.querySelectorAll('input[name="weekday"]:checked')).map(cb => parseInt(cb.value)) :
                undefined,
            dateStart: type === 'holiday' ? ruleElement.querySelector('.date-start').value : undefined,
            dateEnd: type === 'holiday' ? ruleElement.querySelector('.date-end').value : undefined
        };
    }

    setRuleData(ruleElement, ruleData) {
        if (ruleData.name) {
            const nameInput = ruleElement.querySelector('.rule-name-input');
            if (nameInput) nameInput.value = ruleData.name;
        }

        if (ruleData.websites) {
            ruleElement.querySelector('.websites-input').value = ruleData.websites.join('\n');
        }
        if (ruleData.timeStart) {
            ruleElement.querySelector('.time-start').value = ruleData.timeStart;
        }
        if (ruleData.timeEnd) {
            ruleElement.querySelector('.time-end').value = ruleData.timeEnd;
        }
        if (ruleData.frequency) {
            ruleElement.querySelector('.frequency').value = ruleData.frequency;
        }
        if (ruleData.duration) {
            ruleElement.querySelector('.duration').value = ruleData.duration;
        }

        if (ruleData.weekdays) {
            ruleElement.querySelectorAll('input[name="weekday"]').forEach(cb => {
                cb.checked = ruleData.weekdays.includes(parseInt(cb.value));
            });
        }

        if (ruleData.dateStart) {
            ruleElement.querySelector('.date-start').value = ruleData.dateStart;
        }
        if (ruleData.dateEnd) {
            ruleElement.querySelector('.date-end').value = ruleData.dateEnd;
        }
    }

    addReminder() {
        const container = document.getElementById('reminders-list');
        const item = document.createElement('div');
        item.className = 'reminder-item';

        const t = this.getTranslations()[this.currentLanguage];
        item.innerHTML = `
            <input type="text" class="reminder-input" placeholder="${t.reminderPlaceholder}">
            <button class="btn-danger delete-reminder-btn">${t.delete}</button>
        `;
        container.appendChild(item);
        this.saveSettings();
    }

    deleteReminder(itemElement) {
        const t = this.getTranslations()[this.currentLanguage];
        if (confirm(t.deleteReminderConfirm || '确定要删除这个提醒吗？')) {
            itemElement.remove();
            this.saveSettings();
        }
    }

    async fetchHolidayDates(ruleElement) {
        const t = this.getTranslations()[this.currentLanguage];
        const year = new Date().getFullYear();
        alert(`${t.fetchingHolidays || '获取'} ${year} ${t.yearHolidays || '年节假日信息'}`);
    }

    getSettings() {
        const settings = {
            language: this.currentLanguage,
            generalRules: [],
            dailyRules: [],
            holidayRules: [],
            reminders: []
        };

        // 通用规则
        const generalRule = document.querySelector('#general .rule-card');
        if (generalRule) {
            settings.generalRules.push(this.getRuleData(generalRule));
        }

        // 日常规则
        document.querySelectorAll('#daily-rules .rule-card').forEach(rule => {
            settings.dailyRules.push(this.getRuleData(rule));
        });

        // 节日规则
        document.querySelectorAll('#holiday-rules .rule-card').forEach(rule => {
            settings.holidayRules.push(this.getRuleData(rule));
        });

        // 提醒文字
        document.querySelectorAll('.reminder-input').forEach(input => {
            if (input.value.trim()) {
                settings.reminders.push(input.value.trim());
            }
        });

        return settings;
    }

    setSettings(settings) {
        if (!settings) return;

        // 设置语言
        if (settings.language) {
            this.currentLanguage = settings.language;
            document.querySelectorAll('.lang-btn').forEach(btn => btn.classList.remove('active'));
            document.getElementById(`lang${this.currentLanguage === 'zh_CN' ? 'Zh' : 'En'}`).classList.add('active');
        }

        // 通用规则
        if (settings.generalRules && settings.generalRules.length > 0) {
            const generalRule = document.querySelector('#general .rule-card');
            if (generalRule) {
                this.setRuleData(generalRule, settings.generalRules[0]);
            }
        }

        // 日常规则
        if (settings.dailyRules) {
            const container = document.getElementById('daily-rules');
            container.innerHTML = '';
            settings.dailyRules.forEach(ruleData => {
                this.addRule('daily');
                const ruleElement = container.lastElementChild;
                this.setRuleData(ruleElement, ruleData);
            });
        }

        // 节日规则
        if (settings.holidayRules) {
            const container = document.getElementById('holiday-rules');
            container.innerHTML = '';
            settings.holidayRules.forEach(ruleData => {
                this.addRule('holiday');
                const ruleElement = container.lastElementChild;
                this.setRuleData(ruleElement, ruleData);
            });
        }

        // 提醒文字
        if (settings.reminders) {
            const container = document.getElementById('reminders-list');
            container.innerHTML = '';
            settings.reminders.forEach(text => {
                this.addReminder();
                const input = container.lastElementChild.querySelector('.reminder-input');
                input.value = text;
            });
        }

        // 最后更新界面语言
        this.updateUIForLanguage();
    }

    async loadSettings() {
        try {
            const result = await chrome.storage.sync.get(['selfControlSettings']);
            this.setSettings(result.selfControlSettings);
        } catch (error) {
            console.error('加载设置失败:', error);
        }
    }

    async saveSettings() {
        try {
            const settings = this.getSettings();
            console.log('正在保存设置到存储...', settings);

            await chrome.storage.sync.set({ selfControlSettings: settings });

            // 通知背景脚本更新规则
            chrome.runtime.sendMessage({ action: 'updateRules', settings });

            console.log('设置保存成功');
        } catch (error) {
            console.error('保存设置失败:', error);
        }
    }

    debounceSave() {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => this.saveSettings(), 1000);
    }
}

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    new SelfControlPopup();
});
