/**
 * Anything that stops a checkout or portal flow: the app's endpoint refusing or answering
 * something unexpected, a URL the components will not navigate to, Paddle.js failing to load.
 */
export class PaySignalUiError extends Error
{
    /** The HTTP status of the app's endpoint, when the failure was its answer. */
    readonly status: number | undefined;

    /** The lower-level failure this wraps, such as a network error from `fetch`. */
    readonly cause: unknown;

    constructor(message: string, options: { status?: number; cause?: unknown } = {})
    {
        super(message);
        this.name = 'PaySignalUiError';
        this.status = options.status;
        this.cause = options.cause;
    }
}
