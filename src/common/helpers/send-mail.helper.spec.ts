import { sendMail } from './send-mail.helper';

const { smtp } = vi.hoisted(() => ({ smtp: vi.fn() }));
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: smtp }) }));

describe('sendMail', () => {
  const mail = { to: 'mona@example.com', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' };
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('uses SMTP without a relay', async () => {
    vi.stubEnv('MAIL_RELAY_URL', '');
    await sendMail(mail);
    expect(smtp).toHaveBeenCalledWith(mail);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the relay with its token, and fails when the relay does', async () => {
    vi.stubEnv('MAIL_RELAY_URL', 'https://mail.test/api/send');
    vi.stubEnv('MAIL_RELAY_TOKEN', 'secret');
    fetchMock.mockResolvedValueOnce({ ok: true });
    await sendMail(mail);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mail.test/api/send');
    expect(options.headers.Authorization).toBe('Bearer secret');
    expect(JSON.parse(options.body)).toEqual(mail);
    expect(smtp).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 });
    await expect(sendMail(mail)).rejects.toThrow('502');
  });
});
