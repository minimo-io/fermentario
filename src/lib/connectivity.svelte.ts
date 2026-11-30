class ConnectivityStore {
	online = $state(true);
	initialized = $state(false);
	private listening = false;
	private probeTimer: ReturnType<typeof setInterval> | null = null;

	init() {
		if (typeof window === 'undefined' || this.listening) return;
		this.online = navigator.onLine;
		this.initialized = true;
		window.addEventListener('online', this.onOnline);
		window.addEventListener('offline', this.onOffline);
		this.probeTimer = setInterval(() => void this.probe(), 15_000);
		this.listening = true;
	}

	setOnline(value: boolean) {
		this.online = value;
		this.initialized = true;
	}

	private onOnline = () => void this.probe();
	private onOffline = () => this.setOnline(false);
	private probe = async () => {
		try {
			const response = await fetch('/api/vaults', { cache: 'no-store' });
			this.setOnline(response.ok || response.status === 409);
		} catch {
			this.setOnline(false);
		}
	};
}

export const connectivity = new ConnectivityStore();
