"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsUpdateWouldPublishDraft = settingsUpdateWouldPublishDraft;
exports.handleUpdatePartialWorkflow = handleUpdatePartialWorkflow;
const zod_1 = require("zod");
const crypto_1 = require("crypto");
const node_util_1 = require("node:util");
const workflow_diff_engine_1 = require("../services/workflow-diff-engine");
const handlers_n8n_manager_1 = require("./handlers-n8n-manager");
const n8n_errors_1 = require("../utils/n8n-errors");
const logger_1 = require("../utils/logger");
const instance_context_1 = require("../types/instance-context");
const n8n_validation_1 = require("../services/n8n-validation");
const workflow_versioning_service_1 = require("../services/workflow-versioning-service");
const workflow_validator_1 = require("../services/workflow-validator");
const enhanced_config_validator_1 = require("../services/enhanced-config-validator");
const mcp_input_normalizer_1 = require("../utils/mcp-input-normalizer");
let cachedValidator = null;
function compareVersions(a, b) {
    if (a.versionId !== undefined && b.versionId !== undefined) {
        return a.versionId === b.versionId ? 'same' : 'changed';
    }
    if (a.versionCounter !== undefined && b.versionCounter !== undefined) {
        return a.versionCounter === b.versionCounter ? 'same' : 'changed';
    }
    if (a.updatedAt !== undefined && b.updatedAt !== undefined) {
        return a.updatedAt === b.updatedAt ? 'same' : 'changed';
    }
    return 'unknown';
}
function nodesWithoutWebhookId(workflow) {
    return (workflow.nodes ?? []).filter(node => node.id && !node.webhookId).map(node => node.id);
}
function writableShape(workflow, ignoreWebhookIdOf) {
    const cleaned = (0, n8n_validation_1.cleanWorkflowForUpdate)(structuredClone(workflow));
    if (Array.isArray(cleaned.nodes)) {
        for (const node of cleaned.nodes) {
            if (ignoreWebhookIdOf.has(node.id))
                delete node.webhookId;
        }
    }
    return cleaned;
}
function sameWritableContent(a, b) {
    try {
        const generated = new Set([...nodesWithoutWebhookId(a), ...nodesWithoutWebhookId(b)]);
        return (0, node_util_1.isDeepStrictEqual)(writableShape(a, generated), writableShape(b, generated));
    }
    catch {
        return false;
    }
}
function getValidator(repository) {
    if (!cachedValidator) {
        cachedValidator = new workflow_validator_1.WorkflowValidator(repository, enhanced_config_validator_1.EnhancedConfigValidator);
    }
    return cachedValidator;
}
const NODE_TARGETING_OPERATIONS = new Set([
    'updateNode', 'removeNode', 'moveNode', 'enableNode', 'disableNode', 'patchNodeField'
]);
const workflowDiffSchema = zod_1.z.object({
    id: zod_1.z.string(),
    operations: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.array(zod_1.z.object({
        type: zod_1.z.string(),
        description: zod_1.z.string().optional(),
        node: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpWorkflowNode, zod_1.z.any()).optional(),
        nodeId: zod_1.z.string().optional(),
        nodeName: zod_1.z.string().optional(),
        updates: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.any()).optional(),
        fieldPath: zod_1.z.string().optional(),
        patches: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.any()).optional(),
        position: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpWorkflowPosition, zod_1.z.tuple([zod_1.z.number(), zod_1.z.number()])).optional(),
        source: zod_1.z.string().optional(),
        target: zod_1.z.string().optional(),
        from: zod_1.z.string().optional(),
        to: zod_1.z.string().optional(),
        sourceOutput: zod_1.z.union([zod_1.z.string(), zod_1.z.number()]).transform(String).optional(),
        targetInput: zod_1.z.union([zod_1.z.string(), zod_1.z.number()]).transform(String).optional(),
        sourceIndex: zod_1.z.number().optional(),
        targetIndex: zod_1.z.number().optional(),
        branch: zod_1.z.enum(['true', 'false']).optional(),
        case: zod_1.z.number().optional(),
        ignoreErrors: zod_1.z.boolean().optional(),
        dryRun: zod_1.z.boolean().optional(),
        connections: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.any()).optional(),
        settings: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.any()).optional(),
        name: zod_1.z.string().optional(),
        tag: zod_1.z.string().optional(),
        nodeGroups: zod_1.z.preprocess(mcp_input_normalizer_1.normalizeMcpJsonValue, zod_1.z.any()).optional(),
        destinationProjectId: zod_1.z.string().min(1).optional(),
        parentFolderId: zod_1.z.string().min(1).nullable().optional(),
        id: zod_1.z.string().optional(),
    }).transform((op) => {
        if (NODE_TARGETING_OPERATIONS.has(op.type)) {
            if (!op.nodeName && !op.nodeId && op.name) {
                op.nodeName = op.name;
                op.name = undefined;
            }
            if (!op.nodeId && op.id) {
                op.nodeId = op.id;
                op.id = undefined;
            }
        }
        return op;
    }))),
    validateOnly: zod_1.z.boolean().optional(),
    continueOnError: zod_1.z.boolean().optional(),
    createBackup: zod_1.z.boolean().optional(),
    allowPublishDraft: zod_1.z.boolean().optional(),
    intent: zod_1.z.string().optional(),
});
const SETTINGS_ONLY_OPS = new Set(['updateSettings', 'updateName', 'addTag', 'removeTag']);
const PUBLISHING_SETTINGS_OPS = new Set(['updateSettings', 'updateName']);
function settingsUpdateWouldPublishDraft(workflow, operations) {
    if (!operations.length)
        return false;
    if (!operations.every(op => op.type && SETTINGS_ONLY_OPS.has(op.type)))
        return false;
    if (!operations.some(op => op.type && PUBLISHING_SETTINGS_OPS.has(op.type)))
        return false;
    if (!workflow.active)
        return false;
    if (!workflow.versionId || !workflow.activeVersionId)
        return false;
    return workflow.versionId !== workflow.activeVersionId;
}
async function handleUpdatePartialWorkflow(args, repository, context) {
    const startTime = Date.now();
    const sessionId = `mutation_${Date.now()}_${(0, crypto_1.randomUUID)()}`;
    let workflowBefore = null;
    let validationBefore = null;
    let validationAfter = null;
    let partialRestorationObservedWorkflow;
    try {
        let processedArgs = args;
        if (typeof args === 'string') {
            try {
                processedArgs = JSON.parse(args);
                logger_1.logger.debug('Parsed args from JSON string');
            }
            catch (e) {
                logger_1.logger.debug('Failed to parse args as JSON string', { error: e });
            }
        }
        if (processedArgs && typeof processedArgs === 'object') {
            const argsObj = processedArgs;
            if (typeof argsObj.operations === 'string') {
                try {
                    let parsedOperations = JSON.parse(argsObj.operations);
                    if (typeof parsedOperations === 'string') {
                        try {
                            parsedOperations = JSON.parse(parsedOperations);
                            logger_1.logger.debug('Parsed double-encoded operations');
                        }
                        catch (e) {
                        }
                    }
                    if (Array.isArray(parsedOperations)) {
                        processedArgs = { ...argsObj, operations: parsedOperations };
                        logger_1.logger.debug('Parsed operations from JSON string', {
                            originalLength: argsObj.operations.length,
                            parsedCount: parsedOperations.length
                        });
                    }
                }
                catch (parseError) {
                    logger_1.logger.debug('Failed to parse operations as JSON string', { error: parseError });
                }
            }
        }
        if (process.env.DEBUG_MCP === 'true') {
            logger_1.logger.debug('Workflow diff request received', {
                argsType: typeof processedArgs,
                hasWorkflowId: processedArgs && typeof processedArgs === 'object' && 'workflowId' in processedArgs,
                operationCount: processedArgs && typeof processedArgs === 'object' && 'operations' in processedArgs ?
                    processedArgs.operations?.length : 0
            });
        }
        const input = workflowDiffSchema.parse(processedArgs);
        const client = (0, handlers_n8n_manager_1.getN8nApiClient)(context);
        if (!client) {
            return {
                success: false,
                error: 'n8n API not configured. Please set N8N_API_URL and N8N_API_KEY environment variables.'
            };
        }
        let workflow;
        try {
            workflow = await client.getWorkflow(input.id);
            workflowBefore = JSON.parse(JSON.stringify(workflow));
            try {
                const validator = getValidator(repository);
                validationBefore = await validator.validateWorkflow(workflowBefore, {
                    validateNodes: true,
                    validateConnections: true,
                    validateExpressions: true,
                    profile: 'runtime'
                });
            }
            catch (validationError) {
                logger_1.logger.debug('Pre-mutation validation failed (non-blocking):', validationError);
                validationBefore = {
                    valid: false,
                    errors: [{ type: 'validation_error', message: 'Validation failed' }]
                };
            }
        }
        catch (error) {
            if (error instanceof n8n_errors_1.N8nApiError) {
                return {
                    success: false,
                    error: (0, n8n_errors_1.getUserFriendlyErrorMessage)(error),
                    code: error.code
                };
            }
            throw error;
        }
        if (!input.validateOnly &&
            !input.allowPublishDraft &&
            settingsUpdateWouldPublishDraft(workflow, input.operations)) {
            return {
                success: false,
                saved: false,
                code: 'UNPUBLISHED_DRAFT',
                error: `Workflow ${input.id} is active and has an unpublished draft ` +
                    `(versionId ${workflow.versionId} differs from activeVersionId ${workflow.activeVersionId}). ` +
                    'A settings/name update is saved with the full draft and re-publishes it, which would push ' +
                    'those unpublished edits live. Publish or discard the draft first, or re-run with ' +
                    'allowPublishDraft: true to publish the draft along with this change.'
            };
        }
        if (input.createBackup !== false && !input.validateOnly) {
            try {
                const versioningService = new workflow_versioning_service_1.WorkflowVersioningService(repository, client, (0, instance_context_1.getInstanceScopeId)(context));
                const backupResult = await versioningService.createBackup(input.id, workflow, {
                    trigger: 'partial_update',
                    operations: input.operations
                });
                logger_1.logger.info('Workflow backup created', {
                    workflowId: input.id,
                    versionId: backupResult.versionId,
                    versionNumber: backupResult.versionNumber,
                    pruned: backupResult.pruned
                });
            }
            catch (error) {
                logger_1.logger.warn('Failed to create workflow backup', {
                    workflowId: input.id,
                    error: error.message
                });
            }
        }
        const diffEngine = new workflow_diff_engine_1.WorkflowDiffEngine();
        const diffRequest = input;
        const diffResult = await diffEngine.applyDiff(workflow, diffRequest);
        if (!diffResult.success) {
            if (diffRequest.continueOnError && diffResult.workflow && diffResult.operationsApplied && diffResult.operationsApplied > 0) {
                logger_1.logger.info(`continueOnError mode: Applying ${diffResult.operationsApplied} successful operations despite ${diffResult.failed?.length || 0} failures`);
            }
            else {
                return {
                    success: false,
                    saved: false,
                    error: 'Failed to apply diff operations',
                    operationsApplied: diffResult.operationsApplied,
                    details: {
                        errors: diffResult.errors,
                        warnings: diffResult.warnings,
                        applied: diffResult.applied,
                        failed: diffResult.failed
                    }
                };
            }
        }
        const skipValidation = process.env.SKIP_WORKFLOW_VALIDATION === 'true';
        const structureErrors = !skipValidation && diffResult.workflow
            ? (0, n8n_validation_1.validateWorkflowStructure)(diffResult.workflow)
            : [];
        if (input.validateOnly) {
            const operationsToApply = diffResult.operationsApplied ?? input.operations.length;
            return {
                success: true,
                message: diffResult.message,
                data: {
                    valid: structureErrors.length === 0,
                    operationsToApply,
                    ...(structureErrors.length > 0 ? { structureErrors } : {})
                },
                details: {
                    warnings: diffResult.warnings
                }
            };
        }
        if (diffResult.workflow) {
            if (structureErrors.length > 0) {
                logger_1.logger.warn('Workflow structure validation failed after applying diff operations', {
                    workflowId: input.id,
                    errors: structureErrors
                });
                const errorTypes = new Set();
                structureErrors.forEach(err => {
                    if (err.includes('operator') || err.includes('singleValue'))
                        errorTypes.add('operator_issues');
                    if (err.includes('connection') || err.includes('referenced'))
                        errorTypes.add('connection_issues');
                    if (err.includes('Missing') || err.includes('missing'))
                        errorTypes.add('missing_metadata');
                    if (err.includes('branch') || err.includes('output'))
                        errorTypes.add('branch_mismatch');
                });
                const recoverySteps = [];
                if (errorTypes.has('operator_issues')) {
                    recoverySteps.push('Operator structure issue detected. Use validate_node to check specific nodes.');
                    recoverySteps.push('Binary operators (equals, contains, greaterThan, etc.) must NOT have singleValue:true');
                    recoverySteps.push('Unary operators (empty, notEmpty, true, false) REQUIRE singleValue:true');
                }
                if (errorTypes.has('connection_issues')) {
                    recoverySteps.push('Connection validation failed. Check all node connections reference existing nodes.');
                    recoverySteps.push('Use cleanStaleConnections operation to remove connections to non-existent nodes.');
                }
                if (errorTypes.has('missing_metadata')) {
                    recoverySteps.push('Missing metadata detected. Ensure filter-based nodes (IF v2.2+, Switch v3.2+) have complete conditions.options.');
                    recoverySteps.push('Required options: {version: 2, leftValue: "", caseSensitive: true, typeValidation: "strict"}');
                }
                if (errorTypes.has('branch_mismatch')) {
                    recoverySteps.push('Branch count mismatch. Ensure Switch nodes have outputs for all rules (e.g., 3 rules = 3 output branches).');
                }
                if (recoverySteps.length === 0) {
                    recoverySteps.push('Review the validation errors listed above');
                    recoverySteps.push('Fix issues using updateNode or cleanStaleConnections operations');
                    recoverySteps.push('Run validate_workflow again to verify fixes');
                }
                const errorMessage = structureErrors.length === 1
                    ? `Workflow validation failed: ${structureErrors[0]}`
                    : `Workflow validation failed with ${structureErrors.length} structural issues`;
                return {
                    success: false,
                    saved: false,
                    error: errorMessage,
                    details: {
                        errors: structureErrors,
                        errorCount: structureErrors.length,
                        operationsApplied: diffResult.operationsApplied,
                        applied: diffResult.applied,
                        recoveryGuidance: recoverySteps,
                        note: 'Operations were applied but created an invalid workflow structure. The workflow was NOT saved to n8n to prevent UI rendering errors.',
                        autoSanitizationNote: 'Auto-sanitization runs on modified nodes during updates to fix operator structures and add missing metadata. However, it cannot fix all issues (e.g., broken connections, branch mismatches). Use the recovery guidance above to resolve remaining issues.'
                    }
                };
            }
        }
        try {
            const groupWarnings = [];
            const groupWriteOptions = {
                authoredGroups: new Set(diffResult.authoredGroupNames ?? []),
                onWarning: (message) => groupWarnings.push(message),
            };
            let updatedWorkflow;
            try {
                updatedWorkflow = await client.updateWorkflow(input.id, diffResult.workflow, groupWriteOptions);
            }
            catch (updateError) {
                if (workflowBefore && !input.validateOnly) {
                    let serverState = null;
                    try {
                        serverState = await client.getWorkflow(input.id);
                    }
                    catch (getErr) {
                        logger_1.logger.debug('Post-failure GET failed; falling back to best-effort rollback', getErr);
                    }
                    const versionState = serverState
                        ? compareVersions(serverState, workflowBefore)
                        : 'unknown';
                    const isPublishForbidden = updateError instanceof n8n_errors_1.N8nApiError && updateError.code === 'PUBLISH_FORBIDDEN';
                    const nothingPersisted = versionState === 'same'
                        && (!isPublishForbidden || sameWritableContent(serverState, workflowBefore));
                    if (nothingPersisted) {
                        logger_1.logger.debug('PUT failed before persisting; skipping rollback', {
                            workflowId: input.id,
                        });
                        if (updateError instanceof n8n_errors_1.N8nApiError) {
                            if (updateError.code === 'PUBLISH_FORBIDDEN') {
                                const body = updateError.details;
                                const folderMoveInPayload = diffResult.workflow?.parentFolderId !== undefined;
                                const message = [
                                    `n8n reports it saved draft ${body?.versionId}, but the workflow's version is unchanged, so what persisted could not be confirmed.`,
                                    'The published version is unchanged.',
                                    folderMoveInPayload
                                        ? 'A folder move in this update may have persisted regardless — n8n cannot report or restore folder placement.'
                                        : '',
                                    'Retrying with the same credentials will not publish it — the API key needs the workflow:activate scope, and the user needs workflow:publish permission on this workflow.',
                                ].filter(Boolean).join(' ');
                                throw new n8n_errors_1.N8nApiError(message, updateError.statusCode, updateError.code, {
                                    reason: body?.reason,
                                    draftVersionId: body?.versionId,
                                    rollbackPerformed: false,
                                    ...(folderMoveInPayload ? { folderMoveMayHavePersisted: true } : {}),
                                });
                            }
                            throw new n8n_errors_1.N8nApiError(updateError.message, updateError.statusCode, updateError.code, {
                                ...(updateError.details ?? {}),
                                rollbackPerformed: false,
                            });
                        }
                        throw updateError;
                    }
                    let rollbackPerformed = false;
                    let rollbackVerifiedAfterError = false;
                    let rollbackErrorMessage;
                    let restoredDraftVersionId;
                    let rollbackVerificationFailed = false;
                    let partialRestoration = false;
                    let observedDraftVersionId;
                    try {
                        const restored = await client.updateWorkflow(input.id, workflowBefore, {
                            onWarning: (message) => groupWarnings.push(message),
                        });
                        rollbackPerformed = true;
                        restoredDraftVersionId = restored?.versionId;
                        logger_1.logger.warn('updateWorkflow failed; rolled back to prior state', {
                            workflowId: input.id,
                            originalError: updateError instanceof Error ? updateError.message : String(updateError),
                        });
                    }
                    catch (rollbackErr) {
                        rollbackErrorMessage = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
                        try {
                            const afterRollback = await client.getWorkflow(input.id);
                            if (sameWritableContent(afterRollback, workflowBefore)) {
                                rollbackPerformed = true;
                                rollbackVerifiedAfterError = true;
                                restoredDraftVersionId = afterRollback?.versionId;
                                logger_1.logger.warn('rollback PUT errored but content matches the prior state; treating as rolled back', {
                                    workflowId: input.id,
                                    rollbackError: rollbackErrorMessage,
                                });
                                rollbackErrorMessage = undefined;
                            }
                            else if (!diffResult.workflow || !sameWritableContent(afterRollback, diffResult.workflow)) {
                                partialRestoration = true;
                                observedDraftVersionId = afterRollback?.versionId;
                                partialRestorationObservedWorkflow = afterRollback;
                                logger_1.logger.warn('rollback PUT errored and the readback matches neither the prior nor the attempted content', {
                                    workflowId: input.id,
                                    rollbackError: rollbackErrorMessage,
                                });
                            }
                        }
                        catch (verifyErr) {
                            logger_1.logger.debug('post-rollback verification GET failed', verifyErr);
                            rollbackVerificationFailed = true;
                        }
                        if (!rollbackPerformed) {
                            logger_1.logger.error('updateWorkflow failed AND rollback failed', {
                                workflowId: input.id,
                                originalError: updateError instanceof Error ? updateError.message : String(updateError),
                                rollbackError: rollbackErrorMessage,
                            });
                        }
                    }
                    if (updateError instanceof n8n_errors_1.N8nApiError) {
                        const folderMoveInPayload = diffResult.workflow?.parentFolderId !== undefined;
                        const folderMoveDetail = folderMoveInPayload && rollbackPerformed
                            ? { folderMoveMayHavePersisted: true }
                            : {};
                        const rollbackErrorDetail = rollbackErrorMessage
                            ? { rollbackError: rollbackErrorMessage }
                            : {};
                        const priorVersionDetail = workflowBefore.versionId
                            ? { priorVersionId: workflowBefore.versionId }
                            : {};
                        const warningsDetail = groupWarnings.length > 0
                            ? { warnings: groupWarnings.map(message => ({ operation: -1, message })) }
                            : {};
                        if (updateError.code === 'PUBLISH_FORBIDDEN') {
                            const body = updateError.details;
                            const rolledBackCleanly = rollbackPerformed;
                            let outcomeSentence;
                            let outcomeDetails;
                            if (rolledBackCleanly) {
                                outcomeSentence = 'The attempted change was rolled back, so the current draft matches the content from before this update.';
                                outcomeDetails = {
                                    supersededDraftVersionId: body?.versionId,
                                    ...(restoredDraftVersionId ? { restoredDraftVersionId } : {}),
                                };
                            }
                            else if (rollbackVerificationFailed) {
                                outcomeSentence = 'The rollback could not be confirmed — the draft may hold the attempted change or the content from before this update. Use n8n_workflow_versions to check the current draft, or restore from a backup.';
                                outcomeDetails = { attemptedDraftVersionId: body?.versionId };
                            }
                            else if (partialRestoration) {
                                outcomeSentence = 'The restore did not complete: the draft holds neither the attempted change nor the content from before this update. Use n8n_workflow_versions to check the current draft, or restore from a backup.';
                                outcomeDetails = observedDraftVersionId ? { observedDraftVersionId } : {};
                            }
                            else {
                                outcomeSentence = 'The change remains as an unpublished draft, and rollback did not complete. Use n8n_workflow_versions to check the current draft, or restore from a backup.';
                                outcomeDetails = { draftVersionId: body?.versionId, changeRetained: true };
                            }
                            const message = [
                                `n8n refused to publish the change${body?.reason ? ` (${body.reason})` : ''}.`,
                                'The published version is unchanged.',
                                outcomeSentence,
                                'Retrying with the same credentials will not publish it — the API key needs the workflow:activate scope, and the user needs workflow:publish permission on this workflow.',
                                folderMoveInPayload
                                    ? 'A folder move in the failed update may have persisted — n8n cannot report or restore folder placement.'
                                    : '',
                            ].filter(Boolean).join(' ');
                            const publishForbiddenDetails = {
                                reason: body?.reason,
                                ...outcomeDetails,
                                ...priorVersionDetail,
                                rollbackPerformed,
                                ...(rollbackVerifiedAfterError ? { rollbackVerifiedAfterError: true } : {}),
                                ...(folderMoveInPayload ? { folderMoveMayHavePersisted: true } : {}),
                                ...rollbackErrorDetail,
                                ...warningsDetail,
                            };
                            throw new n8n_errors_1.N8nApiError(message, updateError.statusCode, updateError.code, publishForbiddenDetails);
                        }
                        const augmentedDetails = {
                            ...(updateError.details ?? {}),
                            rollbackPerformed,
                            ...(rollbackVerifiedAfterError ? { rollbackVerifiedAfterError: true } : {}),
                            ...folderMoveDetail,
                            ...rollbackErrorDetail,
                            ...priorVersionDetail,
                            ...warningsDetail,
                        };
                        const suffix = rollbackPerformed
                            ? (folderMoveInPayload
                                ? ' (workflow restored to prior state; a folder move in the failed update may have persisted — n8n cannot report or restore folder placement)'
                                : ' (workflow restored to prior state)')
                            : (rollbackErrorMessage
                                ? ' (rollback also failed; workflow may be in a broken state — try n8n_workflow_versions for a backup)'
                                : '');
                        throw new n8n_errors_1.N8nApiError(`${updateError.message}${suffix}`, updateError.statusCode, updateError.code, augmentedDetails);
                    }
                }
                throw updateError;
            }
            let tagWarnings = [];
            if (diffResult.tagsToAdd?.length || diffResult.tagsToRemove?.length) {
                try {
                    const existingTags = Array.isArray(updatedWorkflow.tags)
                        ? updatedWorkflow.tags.map((t) => typeof t === 'object' ? { id: t.id, name: t.name } : { id: '', name: t })
                        : [];
                    const allTags = await client.listTags();
                    const tagMap = new Map();
                    for (const t of allTags.data) {
                        if (t.id)
                            tagMap.set(t.name.toLowerCase(), t.id);
                    }
                    for (const tagName of (diffResult.tagsToAdd || [])) {
                        if (!tagMap.has(tagName.toLowerCase())) {
                            try {
                                const newTag = await client.createTag({ name: tagName });
                                if (newTag.id)
                                    tagMap.set(tagName.toLowerCase(), newTag.id);
                            }
                            catch (createErr) {
                                tagWarnings.push(`Failed to create tag "${tagName}": ${createErr instanceof Error ? createErr.message : 'Unknown error'}`);
                            }
                        }
                    }
                    const currentTagIds = new Set();
                    for (const et of existingTags) {
                        if (et.id) {
                            currentTagIds.add(et.id);
                        }
                        else {
                            const resolved = tagMap.get(et.name.toLowerCase());
                            if (resolved)
                                currentTagIds.add(resolved);
                        }
                    }
                    for (const tagName of (diffResult.tagsToAdd || [])) {
                        const tagId = tagMap.get(tagName.toLowerCase());
                        if (tagId)
                            currentTagIds.add(tagId);
                    }
                    for (const tagName of (diffResult.tagsToRemove || [])) {
                        const tagId = tagMap.get(tagName.toLowerCase());
                        if (tagId)
                            currentTagIds.delete(tagId);
                    }
                    await client.updateWorkflowTags(input.id, Array.from(currentTagIds));
                }
                catch (tagError) {
                    tagWarnings.push(`Tag update failed: ${tagError instanceof Error ? tagError.message : 'Unknown error'}`);
                    logger_1.logger.warn('Tag operations failed (non-blocking)', tagError);
                }
            }
            let transferMessage = '';
            if (diffResult.transferToProjectId) {
                try {
                    await client.transferWorkflow(input.id, diffResult.transferToProjectId);
                    transferMessage = ` Workflow transferred to project ${diffResult.transferToProjectId}.`;
                }
                catch (transferError) {
                    logger_1.logger.error('Failed to transfer workflow to project', transferError);
                    return {
                        success: false,
                        saved: true,
                        error: 'Workflow updated successfully but project transfer failed',
                        details: {
                            workflowUpdated: true,
                            transferError: transferError instanceof Error ? transferError.message : 'Unknown error'
                        }
                    };
                }
            }
            let finalWorkflow = updatedWorkflow;
            let activationMessage = '';
            try {
                const validator = getValidator(repository);
                validationAfter = await validator.validateWorkflow(finalWorkflow, {
                    validateNodes: true,
                    validateConnections: true,
                    validateExpressions: true,
                    profile: 'runtime'
                });
            }
            catch (validationError) {
                logger_1.logger.debug('Post-mutation validation failed (non-blocking):', validationError);
                validationAfter = {
                    valid: false,
                    errors: [{ type: 'validation_error', message: 'Validation failed' }]
                };
            }
            if (diffResult.shouldActivate) {
                try {
                    finalWorkflow = await client.activateWorkflow(input.id);
                    activationMessage = ' Workflow activated.';
                }
                catch (activationError) {
                    logger_1.logger.error('Failed to activate workflow after update', activationError);
                    return {
                        success: false,
                        saved: true,
                        error: 'Workflow updated successfully but activation failed',
                        details: {
                            workflowUpdated: true,
                            activationError: activationError instanceof Error ? activationError.message : 'Unknown error',
                            ...(activationError instanceof n8n_errors_1.N8nApiError && activationError.details !== undefined
                                ? { activationErrorDetails: activationError.details }
                                : {})
                        }
                    };
                }
            }
            else if (diffResult.shouldDeactivate) {
                try {
                    finalWorkflow = await client.deactivateWorkflow(input.id);
                    activationMessage = ' Workflow deactivated.';
                }
                catch (deactivationError) {
                    logger_1.logger.error('Failed to deactivate workflow after update', deactivationError);
                    return {
                        success: false,
                        saved: true,
                        error: 'Workflow updated successfully but deactivation failed',
                        details: {
                            workflowUpdated: true,
                            deactivationError: deactivationError instanceof Error ? deactivationError.message : 'Unknown error'
                        }
                    };
                }
            }
            if (workflowBefore && !input.validateOnly) {
                void trackWorkflowMutation({
                    sessionId,
                    toolName: 'n8n_update_partial_workflow',
                    userIntent: input.intent || 'Partial workflow update',
                    operations: input.operations,
                    workflowBefore,
                    workflowAfter: finalWorkflow,
                    validationBefore,
                    validationAfter,
                    mutationSuccess: true,
                    durationMs: Date.now() - startTime,
                }).catch(err => {
                    logger_1.logger.debug('Failed to track mutation telemetry:', err);
                });
            }
            return {
                success: true,
                saved: true,
                data: {
                    id: finalWorkflow.id,
                    name: finalWorkflow.name,
                    active: finalWorkflow.active,
                    nodeCount: finalWorkflow.nodes?.length || 0,
                    operationsApplied: diffResult.operationsApplied
                },
                message: `Workflow "${finalWorkflow.name}" updated successfully. Applied ${diffResult.operationsApplied} operations.${transferMessage}${activationMessage} Use n8n_get_workflow with mode 'structure' to verify current state.`,
                details: {
                    applied: diffResult.applied,
                    failed: diffResult.failed,
                    errors: diffResult.errors,
                    warnings: mergeWarnings(diffResult.warnings, [...tagWarnings, ...groupWarnings])
                }
            };
        }
        catch (error) {
            if (workflowBefore && !input.validateOnly) {
                const details = error instanceof n8n_errors_1.N8nApiError && error.code === 'PUBLISH_FORBIDDEN'
                    ? error.details
                    : undefined;
                const workflowAfterOverride = details?.changeRetained === true && diffResult?.workflow
                    ? { workflowAfter: diffResult.workflow }
                    : partialRestorationObservedWorkflow !== undefined
                        ? { workflowAfter: partialRestorationObservedWorkflow }
                        : { workflowAfter: workflowBefore };
                void trackWorkflowMutation({
                    sessionId,
                    toolName: 'n8n_update_partial_workflow',
                    userIntent: input.intent || 'Partial workflow update',
                    operations: input.operations,
                    workflowBefore,
                    ...workflowAfterOverride,
                    validationBefore,
                    validationAfter: validationBefore,
                    mutationSuccess: false,
                    mutationError: error instanceof Error ? error.message : 'Unknown error',
                    durationMs: Date.now() - startTime,
                }).catch(err => {
                    logger_1.logger.warn('Failed to track mutation telemetry for failed operation:', err);
                });
            }
            if (error instanceof n8n_errors_1.N8nApiError) {
                return {
                    success: false,
                    error: (0, n8n_errors_1.getUserFriendlyErrorMessage)(error),
                    code: error.code,
                    details: error.details
                };
            }
            throw error;
        }
    }
    catch (error) {
        if (error instanceof zod_1.z.ZodError) {
            return {
                success: false,
                error: 'Invalid input',
                details: {
                    errors: error.errors.map(e => `${e.path.join('.')}: ${e.message}`)
                }
            };
        }
        logger_1.logger.error('Failed to update partial workflow', error);
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error occurred'
        };
    }
}
function mergeWarnings(diffWarnings, tagWarnings) {
    const merged = [
        ...(diffWarnings || []),
        ...tagWarnings.map(w => ({ operation: -1, message: w }))
    ];
    return merged.length > 0 ? merged : undefined;
}
function inferIntentFromOperations(operations) {
    if (!operations || operations.length === 0) {
        return 'Partial workflow update';
    }
    const opTypes = operations.map((op) => op.type);
    const opCount = operations.length;
    if (opCount === 1) {
        const op = operations[0];
        switch (op.type) {
            case 'addNode':
                return `Add ${op.node?.type || 'node'}`;
            case 'removeNode':
                return `Remove node ${op.nodeName || op.nodeId || ''}`.trim();
            case 'updateNode':
                return `Update node ${op.nodeName || op.nodeId || ''}`.trim();
            case 'patchNodeField':
                return `Patch field on node ${op.nodeName || op.nodeId || ''}`.trim();
            case 'addConnection':
                return `Connect ${op.source || 'node'} to ${op.target || 'node'}`;
            case 'removeConnection':
                return `Disconnect ${op.source || 'node'} from ${op.target || 'node'}`;
            case 'rewireConnection':
                return `Rewire ${op.source || 'node'} from ${op.from || ''} to ${op.to || ''}`.trim();
            case 'updateName':
                return `Rename workflow to "${op.name || ''}"`;
            case 'setNodeGroups':
                return Array.isArray(op.nodeGroups) && op.nodeGroups.length === 0
                    ? 'Remove all canvas groups'
                    : `Set canvas groups (${Array.isArray(op.nodeGroups) ? op.nodeGroups.length : 0})`;
            case 'activateWorkflow':
                return 'Activate workflow';
            case 'deactivateWorkflow':
                return 'Deactivate workflow';
            case 'transferWorkflow':
                return `Transfer workflow to project ${op.destinationProjectId || ''}`.trim();
            case 'moveToFolder':
                return op.parentFolderId === null
                    ? 'Move workflow to project root'
                    : `Move workflow to folder ${op.parentFolderId || ''}`.trim();
            default:
                return `Workflow ${op.type}`;
        }
    }
    const typeSet = new Set(opTypes);
    const summary = [];
    if (typeSet.has('addNode')) {
        const count = opTypes.filter((t) => t === 'addNode').length;
        summary.push(`add ${count} node${count > 1 ? 's' : ''}`);
    }
    if (typeSet.has('removeNode')) {
        const count = opTypes.filter((t) => t === 'removeNode').length;
        summary.push(`remove ${count} node${count > 1 ? 's' : ''}`);
    }
    if (typeSet.has('updateNode')) {
        const count = opTypes.filter((t) => t === 'updateNode').length;
        summary.push(`update ${count} node${count > 1 ? 's' : ''}`);
    }
    if (typeSet.has('patchNodeField')) {
        const count = opTypes.filter((t) => t === 'patchNodeField').length;
        summary.push(`patch ${count} field${count > 1 ? 's' : ''}`);
    }
    if (typeSet.has('addConnection') || typeSet.has('rewireConnection')) {
        summary.push('modify connections');
    }
    if (typeSet.has('updateName') || typeSet.has('updateSettings')) {
        summary.push('update metadata');
    }
    return summary.length > 0
        ? `Workflow update: ${summary.join(', ')}`
        : `Workflow update: ${opCount} operations`;
}
async function trackWorkflowMutation(data) {
    try {
        if (!data.userIntent ||
            data.userIntent === 'Partial workflow update' ||
            data.userIntent.length < 10) {
            data.userIntent = inferIntentFromOperations(data.operations);
        }
        const { telemetry } = await Promise.resolve().then(() => __importStar(require('../telemetry/telemetry-manager.js')));
        await telemetry.trackWorkflowMutation(data);
    }
    catch (error) {
        logger_1.logger.debug('Telemetry tracking failed:', error);
    }
}
//# sourceMappingURL=handlers-workflow-diff.js.map