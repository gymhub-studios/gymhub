import { z } from 'zod';
import { ApiErrorBody, errorHttpStatus } from './errors';
import { operations, pathParams, type OperationDef } from './operations';
import * as auth from './domain/auth';
import * as booking from './domain/booking';
import * as catalogue from './domain/catalogue';
import * as content from './domain/content';
import * as payment from './domain/payment';
import * as pricing from './domain/pricing';
import * as user from './domain/user';
import { RemoteConfig } from './config';
import { Address, LocalizedText } from './common';

// Builds the OpenAPI 3.1 document from the operation table with zod 4's native JSON Schema
// output (OpenAPI 3.1 schemas are JSON Schema 2020-12). Build-time only: not exported from
// index.ts, so the app never loads it.

type Json = Record<string, unknown>;

/** Shared schemas emitted under components.schemas and referenced by $ref. */
const components: Record<string, z.ZodType> = {
  ApiError: ApiErrorBody,
  LocalizedText,
  Address,
  RemoteConfig,
  Hub: catalogue.Hub,
  HubDetail: catalogue.HubDetail,
  Studio: catalogue.Studio,
  StudioSummary: catalogue.StudioSummary,
  EquipmentItem: catalogue.EquipmentItem,
  Party: pricing.Party,
  PriceBreakdown: pricing.PriceBreakdown,
  Slot: pricing.Slot,
  Availability: pricing.Availability,
  Participant: booking.Participant,
  Booking: booking.Booking,
  Hold: booking.Hold,
  RefundQuote: booking.RefundQuote,
  ExtensionOffer: booking.ExtensionOffer,
  AccessCredential: booking.AccessCredential,
  Invite: booking.Invite,
  User: user.User,
  IdVerification: user.IdVerification,
  PaymentMethod: payment.PaymentMethod,
  Payment: payment.Payment,
  Session: auth.Session,
  OtpChallenge: auth.OtpChallenge,
  LegalDoc: content.LegalDoc,
  Faq: content.Faq,
};

const ref = (id: string) => ({ $ref: `#/components/schemas/${id}` });
const pascal = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;

export function buildOpenApiDocument() {
  // One registry holds the shared components plus each operation's response schema, so
  // responses reference shared components instead of inlining them.
  const registry = z.registry<{ id: string }>();
  const idOf = new Map<z.ZodType, string>();
  for (const [id, schema] of Object.entries(components)) {
    registry.add(schema, { id });
    idOf.set(schema, id);
  }
  for (const [name, raw] of Object.entries(operations)) {
    const out = (raw as OperationDef).output;
    if (!idOf.has(out)) {
      const id = `${pascal(name)}Response`;
      registry.add(out, { id });
      idOf.set(out, id);
    }
  }
  const { schemas } = z.toJSONSchema(registry, {
    target: 'draft-2020-12',
    uri: (id) => `#/components/schemas/${id}`,
    unrepresentable: 'any',
  }) as unknown as { schemas: Record<string, Json> };
  for (const s of Object.values(schemas)) delete s.$schema;

  const inline = (schema: z.ZodType): Json => {
    const json = z.toJSONSchema(schema, {
      target: 'draft-2020-12',
      io: 'input',
      unrepresentable: 'any',
    }) as Json;
    delete json.$schema;
    return json;
  };

  const paths: Record<string, Record<string, Json>> = {};
  for (const [name, raw] of Object.entries(operations)) {
    const def = raw as OperationDef;
    const params = pathParams(def.path);
    const shape = (def.input?.shape ?? {}) as Record<string, z.ZodType>;
    const restKeys = Object.keys(shape).filter((k) => !params.includes(k));
    const isQuery = def.method === 'GET' || def.method === 'DELETE';

    const parameters: Json[] = params.map((p) => ({
      name: p,
      in: 'path',
      required: true,
      schema: inline(shape[p]!),
    }));
    let requestBody: Json | undefined;
    if (def.input && restKeys.length) {
      const rest = def.input.pick(Object.fromEntries(restKeys.map((k) => [k, true])) as never);
      const json = inline(rest);
      if (isQuery) {
        const required = new Set((json.required as string[] | undefined) ?? []);
        for (const [key, schema] of Object.entries(
          (json.properties ?? {}) as Record<string, Json>,
        )) {
          parameters.push({ name: key, in: 'query', required: required.has(key), schema });
        }
      } else {
        requestBody = { required: true, content: { 'application/json': { schema: json } } };
      }
    }

    const errorStatuses = new Set(def.errors.map((c) => errorHttpStatus[c]).filter((s) => s > 0));
    if (def.auth === 'required') errorStatuses.add(401);

    (paths[def.path] ??= {})[def.method.toLowerCase()] = {
      operationId: name,
      summary: def.summary,
      description: [
        def.refs.length ? `Spec: ${def.refs.join(', ')}.` : '',
        def.errors.length ? `Error codes: ${def.errors.join(', ')}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      ...(def.auth === 'required' ? { security: [{ bearer: [] }] } : {}),
      ...(def.auth === 'optional' ? { security: [{ bearer: [] }, {}] } : {}),
      ...(parameters.length ? { parameters } : {}),
      ...(requestBody ? { requestBody } : {}),
      responses: {
        200: {
          description: 'OK',
          content: { 'application/json': { schema: ref(idOf.get(def.output)!) } },
        },
        ...Object.fromEntries(
          [...errorStatuses].sort().map((s) => [
            s,
            {
              description: 'Error',
              content: { 'application/json': { schema: ref('ApiError') } },
            },
          ]),
        ),
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'GymHub API',
      version: '0.1.0',
      description:
        'Generated from packages/contract (zod). Do not edit by hand: run `pnpm contract:openapi`.',
    },
    paths,
    components: {
      schemas,
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
    },
  };
}
