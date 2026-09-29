// What the Send test event API sends, and the words the page shows for it.

export interface TestEventProvider
{
    provider: string;
    eventTypes: string[];
}

export interface TestEventsResponse
{
    providers: TestEventProvider[];
}

export interface TestEventResult
{
    ok: boolean;
    detail: string;
    eventId: string | null;
    deliveryStatus: string | null;
}
