class SelfControlContent {
    constructor() {
        this.init();
    }

    init() {
        // 只在非阻止页面时记录访问
        if (!window.location.pathname.includes('blocked.html') &&
            !window.location.href.includes('blocked.html')) {
            this.recordPageAccess();
        }
    }

    recordPageAccess() {
        // 页面加载完成后记录访问
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                this.sendAccessRecord();
            });
        } else {
            this.sendAccessRecord();
        }
    }

    sendAccessRecord() {
        try {
            // 延迟发送，确保页面完全加载
            setTimeout(() => {
                chrome.runtime.sendMessage({
                    action: 'recordAccess',
                    url: window.location.href
                }, (response) => {
                    if (chrome.runtime.lastError) {
                        // 忽略扩展上下文无效的错误
                    }
                });
            }, 1000);
        } catch (error) {
            // 忽略错误
        }
    }
}

new SelfControlContent();
