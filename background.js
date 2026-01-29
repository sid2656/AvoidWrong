class SelfControlBackground {
    constructor() {
        this.settings = null;
        this.accessHistory = new Map(); // {hostname: {count: number, lastReset: timestamp}}
        this.blockedTabs = new Set();
        this.pendingAccess = new Set(); // 防止重复记录同一标签页的访问
        this.init();
    }

    async init() {
        await this.loadSettings();
        this.bindEvents();
        this.startCleanupInterval();
    }

    async loadSettings() {
        try {
            const result = await chrome.storage.sync.get(['selfControlSettings']);
            this.settings = result.selfControlSettings || this.getDefaultSettings();
        } catch (error) {
            console.error('加载设置失败:', error);
            this.settings = this.getDefaultSettings();
        }
    }

    getDefaultSettings() {
        return {
            language: 'zh_CN',
            generalRules: [{
                name: '通用规则',
                websites: ['*.youtube.com', '*.tiktok.com', '*.netflix.com'],
                timeStart: '00:00',
                timeEnd: '23:59',
                frequency: 0,
                duration: 60
            }],
            dailyRules: [],
            holidayRules: [],
            reminders: ['你的短期目标还记得吗？']
        };
    }

    bindEvents() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            if (message.action === 'updateRules') {
                this.settings = message.settings;
                this.updateRules();
                sendResponse({success: true});
            } else if (message.action === 'closeTab') {
                if (sender.tab && sender.tab.id) {
                    chrome.tabs.remove(sender.tab.id);
                }
            } else if (message.action === 'logOverride') {
                console.log('用户选择继续访问:', message.data);
            } else if (message.action === 'clearAccessData') {
                this.clearAccessData();
                sendResponse({success: true});
            } else if (message.action === 'tabProcessed') {
                console.log('标签页已处理:', message.url);
            } else if (message.action === 'recordAccess') {
                // 记录实际的网站访问
                this.recordWebsiteAccess(message.url);
                sendResponse({success: true});
            }
            return true;
        });

        // 监听页面完成加载事件 - 这是用户实际访问网站的时刻
        chrome.webNavigation.onCompleted.addListener((details) => {
            if (details.frameId === 0) { // 只处理主框架
                this.handlePageLoad(details);
            }
        });

        // 监听标签页更新完成事件
        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.status === 'complete' && tab.url && !tab.url.startsWith('chrome-extension://')) {
                this.handleTabUpdate(tabId, tab.url);
            }
        });
    }

    startCleanupInterval() {
        setInterval(() => {
            this.cleanupData();
        }, 60 * 1000);
    }

    cleanupData() {
        const now = Date.now();
        const oneHourAgo = now - 60 * 60 * 1000;

        for (const [hostname, data] of this.accessHistory.entries()) {
            if (data.lastReset < oneHourAgo) {
                this.accessHistory.delete(hostname);
            }
        }

        // 清理pendingAccess（保留10秒）
        const tenSecondsAgo = now - 10 * 1000;
        for (const tabKey of this.pendingAccess) {
            const [, timestamp] = tabKey.split('-');
            if (parseInt(timestamp) < tenSecondsAgo) {
                this.pendingAccess.delete(tabKey);
            }
        }
    }

    handlePageLoad(details) {
        if (details.url.startsWith('chrome-extension://') && details.url.includes(chrome.runtime.id)) {
            return;
        }

        // 记录网站访问
        this.recordWebsiteAccess(details.url);

        // 检查是否需要拦截
        this.checkAndBlockNavigation(details);
    }

    handleTabUpdate(tabId, url) {
        if (url.startsWith('chrome-extension://') && url.includes(chrome.runtime.id)) {
            return;
        }

        // 记录网站访问
        this.recordWebsiteAccess(url);

        // 检查是否需要拦截
        this.checkAndBlockTab(tabId, url);
    }

    recordWebsiteAccess(url) {
        try {
            const urlObj = new URL(url);
            const hostname = urlObj.hostname;

            // 检查这个网站是否在任意规则中
            const isRestricted = this.isWebsiteRestricted(hostname);
            if (!isRestricted) {
                return; // 不在限制列表中的网站不记录
            }

            const now = Date.now();
            const tabKey = `${hostname}-${now}`;

            // 防止10秒内重复记录同一网站
            if (this.pendingAccess.has(tabKey)) {
                return;
            }

            this.pendingAccess.add(tabKey);

            // 计算重置时间（下一个整点）
            const resetTime = new Date(now);
            resetTime.setHours(resetTime.getHours() + 1);
            resetTime.setMinutes(0, 0, 0);
            const resetTimestamp = resetTime.getTime();

            if (!this.accessHistory.has(hostname)) {
                // 第一次访问
                this.accessHistory.set(hostname, {
                    count: 1,
                    lastReset: resetTimestamp
                });
                console.log(`📊 记录访问: ${hostname}, 计数: 1`);
            } else {
                const history = this.accessHistory.get(hostname);

                // 检查是否需要重置计数器
                if (now >= history.lastReset) {
                    history.count = 1;
                    history.lastReset = resetTimestamp;
                    console.log(`🔄 重置计数器: ${hostname}, 计数: 1`);
                } else {
                    // 增加计数
                    history.count++;
                    console.log(`📊 记录访问: ${hostname}, 计数: ${history.count}`);
                }
            }

            // 10秒后清理pending标记
            setTimeout(() => {
                this.pendingAccess.delete(tabKey);
            }, 10 * 1000);

        } catch (error) {
            console.error('记录网站访问失败:', error);
        }
    }

    isWebsiteRestricted(hostname) {
        if (!this.settings) return false;

        const now = new Date();
        const currentTime = now.toTimeString().slice(0, 5);
        const currentDate = now.toISOString().slice(0, 10);
        const currentDay = now.getDay();

        // 检查节日规则
        for (const rule of this.settings.holidayRules) {
            if (this.isRuleActive(rule, currentDate, currentTime) && this.matchesUrl(hostname, rule.websites)) {
                return true;
            }
        }

        // 检查日常规则
        for (const rule of this.settings.dailyRules) {
            if (this.isRuleActive(rule, currentDate, currentTime, currentDay) && this.matchesUrl(hostname, rule.websites)) {
                return true;
            }
        }

        // 检查通用规则
        for (const rule of this.settings.generalRules) {
            if (this.isRuleActive(rule, currentDate, currentTime) && this.matchesUrl(hostname, rule.websites)) {
                return true;
            }
        }

        return false;
    }

    async checkAndBlockNavigation(details) {
        if (details.url.startsWith('chrome-extension://') && details.url.includes(chrome.runtime.id)) {
            return;
        }

        const blockResult = await this.shouldBlockUrl(details.url);
        if (blockResult.shouldBlock) {
            const tabKey = `${details.tabId}-${details.url}`;
            if (this.blockedTabs.has(tabKey)) {
                return;
            }

            this.blockedTabs.add(tabKey);

            const blockData = {
                ruleName: blockResult.ruleName,
                ruleType: blockResult.ruleType,
                timeStart: blockResult.timeStart,
                timeEnd: blockResult.timeEnd,
                frequency: blockResult.frequency,
                resetTime: blockResult.resetTime,
                currentCount: blockResult.currentCount
            };

            console.log(`🚫 拦截导航: ${details.url}, 规则: ${blockResult.ruleName}, 计数: ${blockResult.currentCount}/${blockResult.frequency}`);

            chrome.tabs.update(details.tabId, {
                url: chrome.runtime.getURL('blocked.html') +
                     `?originalUrl=${encodeURIComponent(details.url)}` +
                     `&blockData=${encodeURIComponent(JSON.stringify(blockData))}`
            });

            setTimeout(() => {
                this.blockedTabs.delete(tabKey);
            }, 5 * 60 * 1000);
        }
    }

    async checkAndBlockTab(tabId, url) {
        if (url.startsWith('chrome-extension://') && url.includes(chrome.runtime.id)) {
            return;
        }

        const blockResult = await this.shouldBlockUrl(url);
        if (blockResult.shouldBlock) {
            const tabKey = `${tabId}-${url}`;
            if (this.blockedTabs.has(tabKey)) {
                return;
            }

            this.blockedTabs.add(tabKey);

            const blockData = {
                ruleName: blockResult.ruleName,
                ruleType: blockResult.ruleType,
                timeStart: blockResult.timeStart,
                timeEnd: blockResult.timeEnd,
                frequency: blockResult.frequency,
                resetTime: blockResult.resetTime,
                currentCount: blockResult.currentCount
            };

            console.log(`🚫 拦截标签页: ${url}, 规则: ${blockResult.ruleName}, 计数: ${blockResult.currentCount}/${blockResult.frequency}`);

            chrome.tabs.update(tabId, {
                url: chrome.runtime.getURL('blocked.html') +
                     `?originalUrl=${encodeURIComponent(url)}` +
                     `&blockData=${encodeURIComponent(JSON.stringify(blockData))}`
            });

            setTimeout(() => {
                this.blockedTabs.delete(tabKey);
            }, 5 * 60 * 1000);
        }
    }

    async shouldBlockUrl(url) {
        if (!this.settings) return { shouldBlock: false };

        try {
            const urlObj = new URL(url);
            const hostname = urlObj.hostname;
            const now = new Date();
            const currentTime = now.toTimeString().slice(0, 5);
            const currentDate = now.toISOString().slice(0, 10);
            const currentDay = now.getDay();
            const currentTimestamp = now.getTime();

            // 检查节日规则
            for (const rule of this.settings.holidayRules) {
                if (this.isRuleActive(rule, currentDate, currentTime) && this.matchesUrl(hostname, rule.websites)) {
                    const frequencyCheck = this.checkFrequencyLimit(hostname, rule.frequency, currentTimestamp);
                    if (frequencyCheck.shouldBlock) {
                        return {
                            shouldBlock: true,
                            ruleName: rule.name,
                            ruleType: 'holiday',
                            timeStart: rule.timeStart,
                            timeEnd: rule.timeEnd,
                            frequency: rule.frequency,
                            resetTime: frequencyCheck.resetTime,
                            currentCount: frequencyCheck.currentCount
                        };
                    }
                }
            }

            // 检查日常规则
            for (const rule of this.settings.dailyRules) {
                if (this.isRuleActive(rule, currentDate, currentTime, currentDay) && this.matchesUrl(hostname, rule.websites)) {
                    const frequencyCheck = this.checkFrequencyLimit(hostname, rule.frequency, currentTimestamp);
                    if (frequencyCheck.shouldBlock) {
                        return {
                            shouldBlock: true,
                            ruleName: rule.name,
                            ruleType: 'daily',
                            timeStart: rule.timeStart,
                            timeEnd: rule.timeEnd,
                            frequency: rule.frequency,
                            resetTime: frequencyCheck.resetTime,
                            currentCount: frequencyCheck.currentCount
                        };
                    }
                }
            }

            // 检查通用规则
            for (const rule of this.settings.generalRules) {
                if (this.isRuleActive(rule, currentDate, currentTime) && this.matchesUrl(hostname, rule.websites)) {
                    const frequencyCheck = this.checkFrequencyLimit(hostname, rule.frequency, currentTimestamp);
                    if (frequencyCheck.shouldBlock) {
                        return {
                            shouldBlock: true,
                            ruleName: rule.name,
                            ruleType: 'general',
                            timeStart: rule.timeStart,
                            timeEnd: rule.timeEnd,
                            frequency: rule.frequency,
                            resetTime: frequencyCheck.resetTime,
                            currentCount: frequencyCheck.currentCount
                        };
                    }
                }
            }

            return { shouldBlock: false };
        } catch (error) {
            console.error('检查URL失败:', error);
            return { shouldBlock: false };
        }
    }

    checkFrequencyLimit(hostname, frequency, currentTimestamp) {

        console.log(`检查频率限制: ${hostname}, 设置频率: ${frequency}/小时`);

        // 如果频率设置为0或未定义，默认设置为1（不限制）
        const actualFrequency = frequency && frequency > 0 ? frequency : 1;

        if (!this.accessHistory.has(hostname)) {
            // 第一次访问，创建记录
            const resetTime = this.getNextResetTime(currentTimestamp);
            this.accessHistory.set(hostname, {
                count: 1,
                lastReset: resetTime
            });
            console.log(`首次访问 ${hostname}, 计数: 1/${actualFrequency}`);
            return {
                shouldBlock: false,
                resetTime: resetTime,
                currentCount: 1
            };
        }

        const history = this.accessHistory.get(hostname);

        // 检查是否需要重置计数器
        if (currentTimestamp >= history.lastReset) {
            const newResetTime = this.getNextResetTime(currentTimestamp);
            history.count = 1;
            history.lastReset = newResetTime;
            console.log(`重置计数器 ${hostname}, 计数: 1/${actualFrequency}`);
            return {
                shouldBlock: false,
                resetTime: newResetTime,
                currentCount: 1
            };
        }

        // 检查频次限制
        if (history.count >= actualFrequency) {
            console.log(`超出限制 ${hostname}, 计数: ${history.count}/${actualFrequency}, 需要拦截`);
            return {
                shouldBlock: true,
                resetTime: history.lastReset,
                currentCount: history.count
            };
        }

        // 未超出限制
        console.log(`正常访问 ${hostname}, 计数: ${history.count}/${actualFrequency}`);
        return {
            shouldBlock: false,
            resetTime: history.lastReset,
            currentCount: history.count
        };
    }

    getNextResetTime(currentTimestamp) {
        const resetTime = new Date(currentTimestamp);
        resetTime.setHours(resetTime.getHours() + 1);
        resetTime.setMinutes(0, 0, 0);
        return resetTime.getTime();
    }

    isRuleActive(rule, currentDate, currentTime, currentDay = null) {
        if (currentTime < rule.timeStart || currentTime > rule.timeEnd) {
            return false;
        }

        if (rule.dateStart && rule.dateEnd) {
            if (currentDate < rule.dateStart || currentDate > rule.dateEnd) {
                return false;
            }
        }

        if (currentDay !== null && rule.weekdays) {
            if (!rule.weekdays.includes(currentDay)) {
                return false;
            }
        }

        return true;
    }

    matchesUrl(hostname, patterns) {
        return patterns.some(pattern => {
            if (pattern.startsWith('*.')) {
                const domain = pattern.slice(2);
                return hostname === domain || hostname.endsWith('.' + domain);
            } else {
                return hostname === pattern;
            }
        });
    }

    clearAccessData() {
        console.log('清空所有访问数据');
        this.accessHistory.clear();
        this.blockedTabs.clear();
        this.pendingAccess.clear();
        console.log('访问数据已清空');
        return true;
    }

    updateRules() {
        this.accessHistory.clear();
        this.blockedTabs.clear();
        this.pendingAccess.clear();
    }

    getRandomReminder() {
        if (!this.settings || !this.settings.reminders || this.settings.reminders.length === 0) {
            return '你的短期目标还记得吗？';
        }

        const randomIndex = Math.floor(Math.random() * this.settings.reminders.length);
        return this.settings.reminders[randomIndex];
    }
}

const selfControl = new SelfControlBackground();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'getReminder') {
        sendResponse({ reminder: selfControl.getRandomReminder() });
    }
    return true;
});
