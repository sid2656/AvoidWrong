class SelfControlBackground {
    constructor() {
        this.settings = null;
        this.accessCounts = new Map();
        this.durationRecords = new Map();
        this.activeTabs = new Map();
        this.blockedTabs = new Set();
        this.lastResetDate = new Date().toDateString();
        this.settingsLoaded = false;
        this.pendingSave = null;

        this.init();
        // 确保 background 持久运行
        this.keepAlive();
    }

    async init() {
        console.log('🚀 初始化自我控制插件...');
        await this.loadSettings();
        this.bindEvents();
        this.startMonitoringExistingTabs();
        console.log('✅ 插件初始化完成');
    }
// 保持 background 活跃
    keepAlive() {
        // 定期发送心跳信号，确保 background 不休眠
        setInterval(() => {
            console.log('💓 Background heartbeat');
        }, 30 * 1000); // 每30秒一次

        // 监听连接事件，确保 background 活跃
        chrome.runtime.onConnect.addListener((port) => {
            console.log('🔗 连接到端口:', port.name);
            port.onDisconnect.addListener(() => {
                console.log('🔌 端口断开连接:', port.name);
            });
        });
    }

    async loadSettings() {
        return new Promise((resolve, reject) => {
            chrome.storage.sync.get(['selfControlSettings'], (result) => {
                if (chrome.runtime.lastError) {
                    console.error('❌ 加载设置失败:', chrome.runtime.lastError);
                    this.settings = this.getDefaultSettings();
                    this.forceSaveSettings().then(() => {
                        this.settingsLoaded = true;
                        resolve();
                    }).catch(reject);
                } else if (result.selfControlSettings) {
                    console.log('📥 从存储加载设置');
                    this.settings = this.strictValidateSettings(result.selfControlSettings);
                    this.settingsLoaded = true;
                    console.log(`✅ 设置加载完成: ${this.settings.dailyRules.length} 条日常规则`);
                    resolve();
                } else {
                    console.log('ℹ️ 未找到设置，创建默认设置');
                    this.settings = this.getDefaultSettings();
                    this.forceSaveSettings().then(() => {
                        this.settingsLoaded = true;
                        resolve();
                    }).catch(reject);
                }
            });
        });
    }

    // 严格验证设置
    strictValidateSettings(settings) {
        if (!settings || typeof settings !== 'object') {
            console.warn('⚠️ 设置数据无效，使用默认设置');
            return this.getDefaultSettings();
        }

        const validated = {
            language: settings.language || 'zh_CN',
            generalRules: [],
            dailyRules: [],
            holidayRules: [],
            reminders: settings.reminders || ['保持专注！']
        };

        if (Array.isArray(settings.generalRules)) {
            validated.generalRules = this.validateRulesArray(settings.generalRules, '通用规则');
        } else {
            validated.generalRules = this.getDefaultSettings().generalRules;
        }

        if (Array.isArray(settings.dailyRules)) {
            validated.dailyRules = this.validateRulesArray(settings.dailyRules, '日常规则');
        } else {
            validated.dailyRules = [];
        }

        if (Array.isArray(settings.holidayRules)) {
            validated.holidayRules = this.validateRulesArray(settings.holidayRules, '节日规则');
        } else {
            validated.holidayRules = [];
        }

        console.log(`🔧 设置验证: 通用${validated.generalRules.length}条, 日常${validated.dailyRules.length}条, 节日${validated.holidayRules.length}条`);

        return validated;
    }

// 验证规则数组
    validateRulesArray(rules, type) {
        if (!Array.isArray(rules)) return [];

        return rules.map((rule, index) => {
            if (!rule || typeof rule !== 'object') {
                console.warn(`⚠️ ${type} 第${index + 1}条规则无效，已跳过`);
                return null;
            }

            const validatedRule = {
                name: rule.name || `${type} ${index + 1}`,
                websites: Array.isArray(rule.websites) ? [...rule.websites] : [],
                timeStart: rule.timeStart || '00:00',
                timeEnd: rule.timeEnd || '23:59',
                frequency: typeof rule.frequency === 'number' ? rule.frequency : 0,
                duration: typeof rule.duration === 'number' ? rule.duration : 0,
                weekdays: Array.isArray(rule.weekdays) ? [...rule.weekdays] : [],
                dateStart: rule.dateStart || '',
                dateEnd: rule.dateEnd || ''
            };

            return validatedRule;
        }).filter(rule => rule !== null);
    }

    getDefaultSettings() {
        return {
            language: 'zh_CN',
            generalRules: [{
                name: '通用规则',
                websites: [],
                timeStart: '00:00',
                timeEnd: '23:59',
                frequency: 3,
                duration: 2
            }],
            dailyRules: [],
            holidayRules: [],
            reminders: ['保持专注！']
        };
    }

// 强制保存设置（带重试机制）
    async forceSaveSettings() {
        console.log('💾 强制保存设置...');

        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                await this.saveSettingsInternal();
                console.log('✅ 设置保存成功');
                return;
            } catch (error) {
                console.error(`❌ 保存尝试 ${attempt} 失败:`, error);
                if (attempt < 3) {
                    console.log('🔄 重试保存...');
                    await new Promise(resolve => setTimeout(resolve, 500));
                } else {
                    throw new Error('设置保存失败，已重试3次');
                }
            }
        }
    }

// 内部保存方法
    saveSettingsInternal() {
        return new Promise((resolve, reject) => {
            if (!this.settings) {
                reject(new Error('没有设置可保存'));
                return;
            }

            const settingsToSave = JSON.parse(JSON.stringify(this.settings));

            chrome.storage.sync.set({ selfControlSettings: settingsToSave }, () => {
                if (chrome.runtime.lastError) {
                    reject(new Error(`存储错误: ${chrome.runtime.lastError.message}`));
                } else {
                    console.log(`📊 保存成功: 日常规则${settingsToSave.dailyRules.length}条`);
                    resolve();
                }
            });
        });
    }

// 公共保存方法（防重复）
    async saveSettings() {
        if (this.pendingSave) {
            console.log('⏳ 已有保存操作进行中，等待完成...');
            return this.pendingSave;
        }

        this.pendingSave = this.forceSaveSettings().finally(() => {
            this.pendingSave = null;
        });

        return this.pendingSave;
    }

    bindEvents() {
        // 监听导航
        chrome.webNavigation.onCommitted.addListener((details) => {
            if (details.frameId === 0) {
                this.handleNavigation(details);
            }
        });

        // 监听标签页事件
        chrome.tabs.onActivated.addListener((activeInfo) => {
            this.handleTabActivated(activeInfo);
        });

        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.status === 'complete') {
                this.handleTabUpdated(tabId, tab);
            }
        });

        chrome.tabs.onRemoved.addListener((tabId) => {
            this.handleTabRemoved(tabId);
        });

        // 监听消息 - 使用箭头函数绑定this
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            return this.handleMessage(message, sender, sendResponse);
        });

        // 谨慎处理存储变化事件
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace === 'sync' && changes.selfControlSettings && this.settingsLoaded) {
                const newSettings = changes.selfControlSettings.newValue;
                const oldSettings = changes.selfControlSettings.oldValue;

                const isExternalChange = !oldSettings ||
                    JSON.stringify(this.settings) !== JSON.stringify(newSettings);

                if (isExternalChange) {
                    console.log('🔄 检测到外部设置变化，重新加载');
                    this.settings = this.strictValidateSettings(newSettings);
                }
            }
        });

        // 监听扩展启动
        chrome.runtime.onStartup.addListener(() => {
            console.log('🔧 浏览器启动，重新加载设置');
            this.loadSettings().catch(console.error);
        });
    }

// 处理消息 - 修复关闭页签功能
    handleMessage(message, sender, sendResponse) {
        console.log(`📨 收到消息: ${message.action}`, message);

        const handleAsync = async () => {
            try {
                switch (message.action) {
                    case 'updateRules':
                        console.log('🔄 更新规则请求');
                        if (!this.settingsLoaded) {
                            throw new Error('设置尚未加载完成');
                        }

                        const newSettings = this.strictValidateSettings(message.settings);
                        const currentStr = JSON.stringify(this.settings);
                        const newStr = JSON.stringify(newSettings);

                        if (currentStr === newStr) {
                            console.log('ℹ️ 设置无变化');
                            return { success: true, unchanged: true };
                        }

                        this.settings = newSettings;
                        await this.saveSettings();
                        console.log(`✅ 规则更新成功: 日常规则${newSettings.dailyRules.length}条`);
                        return { success: true };

                    case 'addDailyRule':
                        console.log('➕ 添加日常规则');
                        if (!this.settingsLoaded) {
                            throw new Error('设置尚未加载完成');
                        }

                        const newRule = this.validateRulesArray([message.rule], '日常规则')[0];
                        if (newRule) {
                            this.settings.dailyRules.push(newRule);
                            await this.saveSettings();
                            console.log(`✅ 日常规则添加成功，当前共${this.settings.dailyRules.length}条`);
                            return { success: true };
                        } else {
                            return { success: false, error: '规则无效' };
                        }

                    case 'removeDailyRule':
                        console.log('➖ 移除日常规则');
                        if (!this.settingsLoaded) {
                            throw new Error('设置尚未加载完成');
                        }

                        if (this.settings.dailyRules && message.index >= 0 && message.index < this.settings.dailyRules.length) {
                            this.settings.dailyRules.splice(message.index, 1);
                            await this.saveSettings();
                            console.log(`✅ 日常规则移除成功，当前共${this.settings.dailyRules.length}条`);
                            return { success: true };
                        } else {
                            return { success: false, error: '无效的规则索引' };
                        }

                    case 'clearAccessData':
                        this.clearAccessData();
                        return { success: true };

                    case 'getDebugInfo':
                        return this.getDebugInfo();

                    case 'getSettings':
                        if (!this.settingsLoaded) {
                            throw new Error('设置尚未加载完成');
                        }
                        return {
                            success: true,
                            settings: JSON.parse(JSON.stringify(this.settings)),
                            loaded: this.settingsLoaded
                        };

                    case 'forceSaveSettings':
                        await this.forceSaveSettings();
                        return { success: true };

                    case 'checkSettingsHealth':
                        return this.checkSettingsHealth();

                    case 'closeTab':
                        console.log('🗑️ 收到关闭页签请求', sender.tab);
                        // 修复：直接关闭发送消息的标签页
                        if (sender.tab && sender.tab.id) {
                            return new Promise((resolve) => {
                                chrome.tabs.remove(sender.tab.id, () => {
                                    if (chrome.runtime.lastError) {
                                        console.error('关闭页签失败:', chrome.runtime.lastError);
                                        resolve({ success: false, error: chrome.runtime.lastError.message });
                                    } else {
                                        console.log('✅ 页签关闭成功');
                                        resolve({ success: true });
                                    }
                                });
                            });
                        } else {
                            return { success: false, error: '没有可关闭的标签页' };
                        }

                    case 'logOverride':
                        console.log('📝 用户选择继续访问:', message.data);
                        return { success: true };

                    default:
                        return { success: false, error: '未知操作' };
                }
            } catch (error) {
                console.error('消息处理错误:', error);
                return { success: false, error: error.message };
            }
        };

        // 执行异步处理并发送响应
        handleAsync().then(result => {
            sendResponse(result);
        });

        return true; // 保持消息通道开放
    }

// 检查设置健康状态
    checkSettingsHealth() {
        const health = {
            settingsLoaded: this.settingsLoaded,
            settingsExists: !!this.settings,
            dailyRulesCount: this.settings?.dailyRules?.length || 0,
            dailyRulesValid: Array.isArray(this.settings?.dailyRules),
            storageStatus: 'unknown'
        };

        return new Promise((resolve) => {
            chrome.storage.sync.getBytesInUse(['selfControlSettings'], (bytes) => {
                if (chrome.runtime.lastError) {
                    health.storageStatus = 'error: ' + chrome.runtime.lastError.message;
                } else {
                    health.storageStatus = `healthy (${bytes} bytes)`;
                }
                resolve({ success: true, health });
            });
        });
    }

    // 获取调试信息
    getDebugInfo() {
        return {
            success: true,
            data: {
                accessCounts: Object.fromEntries(this.accessCounts),
                durationRecords: Object.fromEntries(this.durationRecords),
                activeTabs: Array.from(this.activeTabs.entries()),
                settings: this.settings ? {
                    ...this.settings,
                    dailyRules: this.settings.dailyRules ? `[${this.settings.dailyRules.length}条规则]` : 'undefined'
                } : null,
                settingsLoaded: this.settingsLoaded,
                currentTime: new Date().toLocaleTimeString(),
                lastResetDate: this.lastResetDate
            }
        };
    }

    // 其余原有方法保持不变...
    async handleNavigation(details) {
        if (this.isInternalUrl(details.url)) return;

        try {
            const url = new URL(details.url);
            const hostname = url.hostname;

            const shouldBlock = await this.shouldBlockAccess(hostname);

            if (shouldBlock) {
                console.log(`🚫 拦截访问: ${hostname}`);
                this.blockNavigation(details.tabId, details.url, hostname);
                return;
            }

            this.recordAccess(hostname);
            console.log(`✅ 允许访问: ${hostname}, 已记录`);

        } catch (error) {
            console.error('导航处理错误:', error);
        }
    }

    async shouldBlockAccess(hostname) {
        if (!this.settingsLoaded || !this.settings) return false;
        this.checkDailyReset();

        const now = new Date();
        const currentTime = now.toTimeString().slice(0, 5);

        const allRules = [
            ...(this.settings.generalRules || []),
            ...(this.settings.dailyRules || []),
            ...(this.settings.holidayRules || [])
        ];

        for (const rule of allRules) {
            if (!this.matchesWebsite(hostname, rule.websites)) continue;
            if (!this.isInTimeWindow(rule, currentTime)) continue;

            if (rule.frequency > 0) {
                const currentCount = this.getAccessCount(hostname);
                if (currentCount >= rule.frequency) {
                    return true;
                }
            }

            if (rule.duration > 0) {
                const currentDuration = this.getCurrentDuration(hostname);
                if (currentDuration >= rule.duration) {
                    return true;
                }
            }
        }

        return false;
    }

    recordAccess(hostname) {
        const currentCount = this.getAccessCount(hostname);
        this.accessCounts.set(hostname, currentCount + 1);
    }

    getAccessCount(hostname) {
        return this.accessCounts.get(hostname) || 0;
    }

    matchesWebsite(hostname, websites) {
        if (!websites || !Array.isArray(websites)) return false;
        return websites.some(pattern => {
            if (pattern.startsWith('*.')) {
                const domain = pattern.slice(2);
                return hostname === domain || hostname.endsWith('.' + domain);
            }
            return hostname === pattern;
        });
    }

    isInternalUrl(url) {
        return url.startsWith('chrome://') ||
               url.startsWith('chrome-extension://') ||
               url.includes('blocked.html');
    }

    clearAccessData() {
        this.accessCounts.clear();
        this.durationRecords.clear();
        for (const [tabId] of this.activeTabs.entries()) {
            this.stopDurationMonitoring(tabId);
        }
        this.activeTabs.clear();
        this.startMonitoringExistingTabs();
        console.log('🧹 所有访问数据已清空');
    }

    // 其他原有方法...
    handleTabActivated(activeInfo) {
        chrome.tabs.get(activeInfo.tabId, (tab) => {
            if (tab && tab.url && !this.isInternalUrl(tab.url)) {
                this.startDurationMonitoring(activeInfo.tabId, tab.url);
            }
        });
    }

    handleTabUpdated(tabId, tab) {
        if (tab.url && !this.isInternalUrl(tab.url)) {
            chrome.tabs.query({active: true}, (activeTabs) => {
                const isActive = activeTabs.some(activeTab => activeTab.id === tabId);
                if (isActive) {
                    this.startDurationMonitoring(tabId, tab.url);
                }
            });
        }
    }

    handleTabRemoved(tabId) {
        this.stopDurationMonitoring(tabId);
    }

    startDurationMonitoring(tabId, url) {
        try {
            const urlObj = new URL(url);
            const hostname = urlObj.hostname;
            if (!this.isRestrictedWebsite(hostname)) return;
            if (this.activeTabs.has(tabId)) {
                this.stopDurationMonitoring(tabId);
            }
            const startTime = Date.now();
            const timer = setInterval(() => {
                this.updateDuration(hostname);
            }, 1000);
            this.activeTabs.set(tabId, {
                hostname: hostname,
                startTime: startTime,
                timer: timer
            });
        } catch (error) {
            console.error('开始时长监控失败:', error);
        }
    }

    stopDurationMonitoring(tabId) {
        if (this.activeTabs.has(tabId)) {
            const tabInfo = this.activeTabs.get(tabId);
            clearInterval(tabInfo.timer);
            this.activeTabs.delete(tabId);
        }
    }

    updateDuration(hostname) {
        const today = new Date().toDateString();
        if (!this.durationRecords.has(hostname)) {
            this.durationRecords.set(hostname, {
                date: today,
                totalSeconds: 1
            });
        } else {
            const record = this.durationRecords.get(hostname);
            if (record.date !== today) {
                record.date = today;
                record.totalSeconds = 1;
            } else {
                record.totalSeconds += 1;
            }
        }
    }

    getCurrentDuration(hostname) {
        const today = new Date().toDateString();
        if (!this.durationRecords.has(hostname)) {
            return 0;
        }
        const record = this.durationRecords.get(hostname);
        if (record.date !== today) {
            record.date = today;
            record.totalSeconds = 0;
            return 0;
        }
        return Math.floor(record.totalSeconds / 60);
    }

    blockNavigation(tabId, originalUrl, hostname) {
        const tabKey = `${tabId}-${hostname}`;
        if (this.blockedTabs.has(tabKey)) return;
        this.blockedTabs.add(tabKey);
        const blockInfo = this.getBlockInfo(hostname);
        const blockedUrl = chrome.runtime.getURL('blocked.html') +
            `?originalUrl=${encodeURIComponent(originalUrl)}` +
            `&blockData=${encodeURIComponent(JSON.stringify(blockInfo))}`;
        chrome.tabs.update(tabId, { url: blockedUrl });
        setTimeout(() => {
            this.blockedTabs.delete(tabKey);
        }, 5 * 60 * 1000);
    }

    getBlockInfo(hostname) {
        if (!this.settings) return {};
        const now = new Date();
        const currentTime = now.toTimeString().slice(0, 5);
        const allRules = [
            ...this.settings.generalRules,
            ...this.settings.dailyRules,
            ...this.settings.holidayRules
        ];
        for (const rule of allRules) {
            if (this.matchesWebsite(hostname, rule.websites) &&
                this.isInTimeWindow(rule, currentTime)) {
                const currentCount = this.getAccessCount(hostname);
                const currentDuration = this.getCurrentDuration(hostname);
                return {
                    ruleName: rule.name,
                    ruleType: 'general',
                    timeStart: rule.timeStart,
                    timeEnd: rule.timeEnd,
                    frequency: rule.frequency,
                    duration: rule.duration,
                    currentCount: currentCount,
                    currentDuration: currentDuration,
                    blockReason: currentCount >= rule.frequency ? 'frequency' : 'duration'
                };
            }
        }
        return {};
    }

    checkDailyReset() {
        const today = new Date().toDateString();
        if (this.lastResetDate !== today) {
            this.accessCounts.clear();
            this.durationRecords.clear();
            this.lastResetDate = today;
        }
    }

    startMonitoringExistingTabs() {
        chrome.tabs.query({}, (tabs) => {
            let monitoredCount = 0;
            tabs.forEach(tab => {
                if (tab.url && !this.isInternalUrl(tab.url) && tab.active) {
                    this.startDurationMonitoring(tab.id, tab.url);
                    monitoredCount++;
                }
            });
        });
    }

    isInTimeWindow(rule, currentTime) {
        return currentTime >= rule.timeStart && currentTime <= rule.timeEnd;
    }

    isRestrictedWebsite(hostname) {
        if (!this.settings) return false;
        const now = new Date();
        const currentTime = now.toTimeString().slice(0, 5);
        const allRules = [
            ...this.settings.generalRules,
            ...this.settings.dailyRules,
            ...this.settings.holidayRules
        ];
        return allRules.some(rule =>
            this.matchesWebsite(hostname, rule.websites) &&
            this.isInTimeWindow(rule, currentTime)
        );
    }
}

const background = new SelfControlBackground();
