---
title: NCA-AIIO Sample Set
exam: NCA-AIIO
source_files: sample.pdf
questions: 3
---

## Q1
section: AI Infrastructure
objective: 2.10 Explain the purpose and benefits of a DPU in a data center.
difficulty: Easy

A cloud provider wants to offload networking, storage and security processing from host CPUs so more CPU cycles are left for tenant workloads. Which component is designed for this?

- [ ] A second CPU socket
  > Adding a CPU adds capacity but does not offload infrastructure tasks.
- [x] An NVIDIA BlueField DPU
- [ ] A larger GPU
  > GPUs accelerate application compute, not infrastructure services.
- [ ] More system memory
  > Memory does not run infrastructure services.

### Explanation
A DPU (data processing unit) such as NVIDIA BlueField runs networking, storage and security services on the card itself, freeing host CPU cores.

**Remember this:** DPU = infrastructure offload and isolation.

**Sources**
- [NVIDIA BlueField DPU](https://www.nvidia.com/en-us/networking/products/data-processing-unit/)

## Q2
section: AI Operations
objective: 3.3 Articulate the key measures and criteria related to monitoring GPUs.
difficulty: Medium

Which two metrics best show whether a training job keeps its GPUs busy? (Choose two.)

- [x] GPU utilization
- [x] SM (streaming multiprocessor) activity
- [ ] Fan speed
  > Fan speed reflects cooling, not workload efficiency.
- [ ] BIOS version
  > A firmware version is not a performance metric.

### Explanation
GPU utilization and SM activity show how much of the time and how many of the GPU's compute units are doing work.

## Q3
section: Essential AI Knowledge
objective: 1.2 Compare and contrast training and inference architecture requirements and considerations.

Which statement about inference compared with training is generally true?

- [ ] Inference needs more GPU memory than training the same model
- [x] Inference is usually latency-sensitive and runs on smaller batches
- [ ] Inference always requires multi-node clusters
- [ ] Inference updates the model's weights

### Explanation
Training is throughput-oriented and updates weights; inference serves requests with low latency, often with small batches.
