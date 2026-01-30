class BlockedPage {
    constructor() {
        this.originalUrl = '';
        this.reminder = '';
        this.blockData = null;
        this.hasNavigated = false;
        this.currentLanguage = 'zh_CN';
        this.init();
    }

    init() {
        this.parseUrlParams();
        this.loadLanguageSetting();
        this.bindEvents();
        this.loadReminder();
        this.updateUIForLanguage();
        this.updateUI();
        this.startCountdown();

        this.markTabAsProcessed();
    }

    async loadLanguageSetting() {
        try {
            const result = await new Promise((resolve) => {
                chrome.storage.sync.get(['selfControlSettings'], resolve);
            });
            if (result.selfControlSettings && result.selfControlSettings.language) {
                this.currentLanguage = result.selfControlSettings.language;
            }
        } catch (error) {
            console.error('加载语言设置失败:', error);
        }
    }

    parseUrlParams() {
        const urlParams = new URLSearchParams(window.location.search);
        this.originalUrl = urlParams.get('originalUrl') || '';
        try {
            this.blockData = JSON.parse(urlParams.get('blockData') || '{}');
        } catch (e) {
            this.blockData = {};
        }
    }

    bindEvents() {
        document.getElementById('closeTab').addEventListener('click', () => this.closeTab());
        document.getElementById('continueAccess').addEventListener('click', () => this.continueAccess());

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeTab();
            } else if (e.key === 'Enter') {
                this.continueAccess();
            }
        });
    }

    updateUIForLanguage() {
        const translations = this.getTranslations();
        const t = translations[this.currentLanguage];

        // 更新页面标题
        document.title = t.blockedTitle + ' - ' + t.appName;

        // 更新标题
        document.getElementById('title').textContent = t.blockedTitle;

        // 更新按钮文字
        document.getElementById('closeTab').textContent = t.closeTab;
        document.getElementById('continueAccess').textContent = t.continueAccess;
    }

    getTranslations() {
        return {
            zh_CN: {
                appName: '避错',
                blockedTitle: '访问受限',
                blockedMessage: '避开此网站，专注正确之事',
                blockedTitle: '访问受限',
                closeTab: '关闭页签',
                continueAccess: '继续访问',
                restrictedSite: '被限制的网站',
                triggerRule: '触发规则',
                ruleName: '规则名称',
                ruleType: '限制类型',
                timeWindow: '时间窗口',
                accessFrequency: '访问频次',
                nextAccessTime: '下次可访问时间',
                generalRule: '通用规则',
                dailyRule: '日常规则',
                holidayRule: '节日规则',
                unknownRule: '未知规则',

                blockReason: '拦截原因',
                durationExceeded: '每日时长超限',
                frequencyExceeded: '访问频次超限',
                dailyDuration: '今日时长',
                minutes: '分钟'
            },
            en: {
                appName: 'AvoidWrong',
                blockedTitle: 'Access Restricted',
                blockedMessage: 'Avoid this website, focus on the right things',
                blockedTitle: 'Access Restricted',
                closeTab: 'Close Tab',
                continueAccess: 'Continue Access',
                restrictedSite: 'Restricted Website',
                triggerRule: 'Trigger Rule',
                ruleName: 'Rule Name',
                ruleType: 'Rule Type',
                timeWindow: 'Time Window',
                accessFrequency: 'Access Frequency',
                nextAccessTime: 'Next Access Time',
                generalRule: 'General Rule',
                dailyRule: 'Daily Rule',
                holidayRule: 'Holiday Rule',
                unknownRule: 'Unknown Rule',

                blockReason: 'Block Reason',
                durationExceeded: 'Daily duration exceeded',
                frequencyExceeded: 'Access frequency exceeded',
                dailyDuration: 'Today\'s Duration',
                minutes: 'minutes'
            }
        };
    }

    async loadReminder() {
        try {
            const response = await new Promise((resolve) => {
                chrome.runtime.sendMessage({action: 'getReminder'}, (response) => {
                    resolve(response);
                });
            });
            this.reminder = response?.reminder || '你的短期目标还记得吗？';
            this.updateReminder();
        } catch (error) {
            console.error('加载提醒失败:', error);
            this.reminder = '你的短期目标还记得吗？';
            this.updateReminder();
        }
    }

    updateUI() {
        const t = this.getTranslations()[this.currentLanguage];

        if (this.originalUrl) {
            document.getElementById('urlInfo').textContent = `${t.restrictedSite}: ${this.originalUrl}`;
        }

        if (this.blockData.ruleName) {
            document.getElementById('ruleInfo').style.display = 'block';
            const ruleDetails = document.getElementById('ruleDetails');

            let detailsHtml = `
                <div><strong>${t.ruleName}:</strong> ${this.blockData.ruleName}</div>
                <div><strong>${t.ruleType}:</strong> ${this.getRuleTypeText()}</div>
            `;

            if (this.blockData.timeStart && this.blockData.timeEnd) {
                detailsHtml += `<div><strong>${t.timeWindow}:</strong> ${this.blockData.timeStart} - ${this.blockData.timeEnd}</div>`;
            }

            // 显示拦截原因
            if (this.blockData.blockReason === 'duration') {
                detailsHtml += `<div><strong>${t.blockReason}:</strong> ${t.durationExceeded}</div>`;
                if (this.blockData.currentDuration && this.blockData.duration) {
                    detailsHtml += `<div><strong>${t.dailyDuration}:</strong> ${this.blockData.currentDuration}/${this.blockData.duration} ${t.minutes}</div>`;
                }
            } else {
                detailsHtml += `<div><strong>${t.blockReason}:</strong> ${t.frequencyExceeded}</div>`;
                if (this.blockData.currentCount && this.blockData.frequency) {
                    detailsHtml += `<div><strong>${t.accessFrequency}:</strong> ${this.blockData.currentCount}/${this.blockData.frequency}</div>`;
                }
            }

            ruleDetails.innerHTML = detailsHtml;
        }
    }

    getRuleTypeText() {
        const t = this.getTranslations()[this.currentLanguage];
        const types = {
            'general': t.generalRule,
            'daily': t.dailyRule,
            'holiday': t.holidayRule
        };
        return types[this.blockData.ruleType] || t.unknownRule;
    }

    updateReminder() {
        document.getElementById('reminder').textContent = this.reminder;
    }

    startCountdown() {
        if (!this.blockData.resetTime) {
            document.getElementById('stats').style.display = 'none';
            return;
        }

        const t = this.getTranslations()[this.currentLanguage];

        const updateCountdown = () => {
            const now = Date.now();
            const diff = this.blockData.resetTime - now;

            if (diff <= 0) {
                document.getElementById('stats').style.display = 'none';
                const continueBtn = document.getElementById('continueAccess');
                continueBtn.textContent = t.continueAccess;
                continueBtn.onclick = () => {
                    if (!this.hasNavigated) {
                        this.hasNavigated = true;
                        this.safeNavigate(this.originalUrl);
                    }
                };
                return;
            }

            const hours = Math.floor(diff / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((diff % (1000 * 60)) / 1000);

            document.getElementById('stats').style.display = 'block';
            document.getElementById('stats').innerHTML = `${t.nextAccessTime}: <span class="time-remaining" id="timeRemaining">${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}</span>`;
        };

        updateCountdown();
        this.countdownInterval = setInterval(updateCountdown, 1000);
    }

    markTabAsProcessed() {
        try {
            chrome.runtime.sendMessage({
                action: 'tabProcessed',
                url: this.originalUrl
            });
        } catch (error) {
            console.log('标记标签页完成');
        }
    }

    closeTab() {
        try {
            chrome.runtime.sendMessage({action: 'closeTab'});
        } catch (error) {
            window.close();
        }
    }

    continueAccess() {
        if (this.hasNavigated) return;

        this.hasNavigated = true;

        if (this.countdownInterval) {
            clearInterval(this.countdownInterval);
        }

        try {
            chrome.runtime.sendMessage({
                action: 'logOverride',
                data: {
                    url: this.originalUrl,
                    rule: this.blockData.ruleName,
                    timestamp: new Date().toISOString()
                }
            });
        } catch (error) {
            console.log('记录继续访问');
        }

        this.safeNavigate(this.originalUrl);
    }

    safeNavigate(url) {
        if (!url) return;

        try {
            window.location.replace(url);
        } catch (error) {
            window.location.href = url;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new BlockedPage();
});
