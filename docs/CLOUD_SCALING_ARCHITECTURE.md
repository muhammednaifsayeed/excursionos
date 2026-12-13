# ExcursionOS Cloud Scaling Architecture

## Scope and deployment intent

This document describes the production target architecture; it does not claim that the local ExcursionOS stack has already been deployed to AWS. The application tier is active in two AWS regions:

| Region | Role | Kubernetes cluster |
|---|---|---|
| `ap-south-1` (Mumbai) | Primary API writer and production traffic home | ExcursionOS EKS Mumbai |
| `ap-southeast-1` (Singapore) | Active serving cell and disaster recovery region | ExcursionOS EKS Singapore |

Both EKS cells run the stateless Express BFF and can serve traveler and guide requests. PostgreSQL has one authoritative writer at a time: the Mumbai Aurora writer is primary during normal operation, with Singapore cross-region replicas serving eligible reads. On a regional incident, the recovery process promotes the Singapore cluster and changes the writer endpoint before writes are enabled. This is active-active at the application and read-serving tiers, with single-writer database consistency; simultaneous independent writes in both regions would need a separate conflict-resolution design.

## Traffic and security path

1. Route 53 latency-based records direct clients to the nearest healthy regional Application Load Balancer (ALB).
2. AWS WAF web ACLs on both ALBs apply managed protections and application-specific rate limits.
3. Each ALB forwards HTTPS traffic to the regional EKS ingress and Kubernetes service on port 5000.
4. EKS pods run the Express BFF behind readiness checks. Stateless pods scale independently in each region.

Use Route 53 health evaluation and regional ALB health checks to withdraw an unhealthy cell. Keep TLS certificates, WAF rules, DNS records, and deployment configuration consistent across regions. Secrets belong in AWS Secrets Manager or Parameter Store and are synchronized into each cluster through the approved secret delivery mechanism; they must not be committed to this repository.

## Data and event services

- **Amazon Aurora Global Database (PostgreSQL):** The Mumbai cluster is the normal write region. Singapore maintains cross-region read replicas and is promoted during regional recovery. The design target is **RPO below one second and RTO below one second**. These are service objectives to validate with measured failover exercises, not guarantees established by these manifests. A sub-second recovery objective requires pre-provisioned capacity, automated health detection and promotion, application connection recovery, and tested Route 53/ALB convergence.
- **Amazon ElastiCache for Redis:** Deploy Redis with Multi-AZ, automatic failover, encryption in transit and at rest, and regional replication appropriate to cache semantics. Treat seat inventory as PostgreSQL-authoritative; invalidate or rebuild Redis state after failover rather than assuming asynchronous cache replication is authoritative.
- **Amazon MQ for RabbitMQ:** Use managed brokers in each application region with TLS, durable queues, dead-letter handling, and tested cross-region event recovery. PostgreSQL outbox rows remain the source for replaying unpublished domain events.
- **MongoDB:** If the MongoDB-backed review and media features are retained in production, deploy a managed, multi-AZ MongoDB service with an explicit cross-region backup/replication policy. It is outside the requested AWS resource set and is not represented in the Kubernetes manifest.

## Kubernetes scaling and probes

Apply `docs/k8s/deployment.yaml` to each EKS cluster. Set the image to the region's ECR repository and provide the cluster-specific secret. The Deployment requests three replicas, spreads pods across nodes, exposes liveness and readiness probes at `/api/health`, and declares CPU and memory requests and limits. The HPA scales from three to twenty replicas based on CPU utilization. Tune replica limits, resource sizing, and probe thresholds using load tests and production telemetry before assigning an availability SLO.

## Regional rollout and recovery

1. Build one immutable backend image and publish it to both regional ECR registries.
2. Apply the same Kubernetes manifest/configuration to both clusters, with region-specific secrets and service endpoints.
3. Verify `/api/health`, booking write/read paths, RabbitMQ outbox drain, and Redis invalidation in each region before shifting traffic.
4. During a primary-region failure, stop or fence old-writer traffic, promote the Aurora secondary, update the writer endpoint, verify data and event state, then restore write traffic through the healthy regional ALB.
5. After recovery, resynchronize the returning database region as a replica before restoring normal routing. Perform regular failover and failback exercises and record measured RPO/RTO.

## DNS and ALB record model

Create one regional ALB per EKS cluster. Publish Route 53 latency-based alias records for the public API hostname, one alias targeting each regional ALB, with health evaluation enabled. Attach the regional AWS WAF web ACL to each ALB. Route 53 records, ALB ARNs, WAF ACL ARNs, domain names, and certificates are infrastructure values managed outside the application manifest.
