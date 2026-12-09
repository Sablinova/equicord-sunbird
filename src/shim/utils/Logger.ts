/**
 * Minimal Equicord/Vencord `Logger` shim backed by `phoenix.log`.
 */
export class Logger {
    constructor(private readonly name: string) {}

    private format(args: unknown[]): unknown[] {
        return [`[${this.name}]`, ...args];
    }

    info(...args: unknown[]): void {
        phoenix.log.info(...this.format(args));
    }

    warn(...args: unknown[]): void {
        phoenix.log.warn(...this.format(args));
    }

    error(...args: unknown[]): void {
        phoenix.log.error(...this.format(args));
    }

    debug(...args: unknown[]): void {
        phoenix.log.debug(...this.format(args));
    }
}
