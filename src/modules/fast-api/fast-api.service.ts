import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfigNames } from '@config';
import { getFetch } from './helpers';
import { fastapiEndpoints } from '@common/constant/fastApi';

/** Called by a background job, for hours of readings at once. */
const ANALYSIS_TIMEOUT_MS = 120_000;

@Injectable()
export class FastApiService {
  private readonly baseUrl: string;
  private readonly serviceToken: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = this.config.getOrThrow<string>(ConfigNames.FASTAPI_URL);
    this.serviceToken = this.config.getOrThrow<string>(ConfigNames.SERVICE_TOKEN);
  }

  async FastApiHealthCheck() {
    const response = await getFetch(this.baseUrl, this.serviceToken, fastapiEndpoints.healthCheck, 'POST');
    if (!response.ok) throw new Error(`Failed to connect to FastAPI: ${response.status} ${response.statusText}`);

    return response.json();
  }

  /** Finds the incidents in a ride. The caller checks the answer against its schema. */
  async analyzeTrip(ride: object): Promise<unknown> {
    const { analyzeTrip } = fastapiEndpoints;
    const response = await getFetch(this.baseUrl, this.serviceToken, analyzeTrip, 'POST', ride, ANALYSIS_TIMEOUT_MS);
    if (!response.ok) throw new Error(`FastAPI could not analyze the trip: ${response.status} ${await response.text()}`);

    return response.json();
  }

  async getCoachingTips() {
    const response = await getFetch(this.baseUrl, this.serviceToken, fastapiEndpoints.coachingTips, 'GET');
    if (!response.ok) throw new Error(`Failed to connect to FastAPI: ${response.status} ${response.statusText}`);

    return response.json();
  }

  async getWhatWentWell() {
    const response = await getFetch(this.baseUrl, this.serviceToken, fastapiEndpoints.whatWentWell, 'GET');
    if (!response.ok) throw new Error(`Failed to connect to FastAPI: ${response.status} ${response.statusText}`);

    return response.json();
  }

  async getWhatToImprove() {
    const response = await getFetch(this.baseUrl, this.serviceToken, fastapiEndpoints.whatToImprove, 'GET');
    if (!response.ok) throw new Error(`Failed to connect to FastAPI: ${response.status} ${response.statusText}`);

    return response.json();
  }

  async getrecommendations() {
    const response = await getFetch(this.baseUrl, this.serviceToken, fastapiEndpoints.recommendations, 'GET');
    if (!response.ok) throw new Error(`Failed to connect to FastAPI: ${response.status} ${response.statusText}`);

    return response.json();
  }
}
