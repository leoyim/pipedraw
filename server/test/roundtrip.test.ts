import { describe, it, expect } from 'vitest';
import { parseJenkinsfile } from '../src/parser/parser.js';
import { generateJenkinsfile } from '../src/generator/generate.js';
import { normalizeIR, dedent } from '../src/ir/normalize.js';
import type { IRDocument } from '../src/ir/types.js';

// 核心验收标准:
//   normalize(parse(generate(IR))) == normalize(IR)   —— IR 往返
//   Generate(Parse(Code)) 语义等价                     —— 代码往返

function roundTripCode(code: string) {
  const p1 = parseJenkinsfile(code);
  if (!p1.ir) throw new Error(`解析失败: ${JSON.stringify(p1.diagnostics)}`);
  const code2 = generateJenkinsfile(p1.ir);
  const p2 = parseJenkinsfile(code2);
  if (!p2.ir) throw new Error(`再解析失败: ${JSON.stringify(p2.diagnostics)}\n--- generated ---\n${code2}`);
  return {
    first: p1, generated: code2, second: p2,
    equal: JSON.stringify(normalizeIR(p1.ir)) === JSON.stringify(normalizeIR(p2.ir)),
  };
}

function makeIRFromCode(code: string): IRDocument {
  const p = parseJenkinsfile(code);
  if (!p.ir) throw new Error(JSON.stringify(p.diagnostics));
  return p.ir;
}

describe('round-trip: 基础结构', () => {
  it('agent any + 简单 steps', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Build') {
            steps {
                echo 'hello'
                sh 'mvn -B clean package'
                checkout scm
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("stage('Build')");
    expect(r.generated).toContain("sh 'mvn -B clean package'");
  });

  it('agent 块式 label + docker', () => {
    const r = roundTripCode(`pipeline {
    agent {
        docker {
            image 'maven:3.9'
            args '-v /data:/data'
        }
    }
    stages {
        stage('Build') {
            steps { sh 'mvn package' }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("image 'maven:3.9'");
    expect(r.generated).toContain("args '-v /data:/data'");
  });

  it('agent 块式 label：解析后 stage 不丢失', () => {
    const r = roundTripCode(`pipeline {
    agent {
        label 'linux'
    }
    stages {
        stage('Build') {
            steps { sh 'npm run build' }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("label 'linux'");
    expect(r.first.ir?.pipeline.stages.length).toBe(1);
    expect(r.second.ir?.pipeline.stages.length).toBe(1);
  });

  it('environment + options + parameters + triggers + tools', () => {
    const r = roundTripCode(`pipeline {
    agent any
    environment {
        APP_ENV = 'production'
        BUILD_TAG_G = "build-\${env.BUILD_NUMBER}"
    }
    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10'))
        disableConcurrentBuilds()
    }
    parameters {
        string(name: 'BRANCH', defaultValue: 'main', description: '目标分支')
        booleanParam(name: 'SKIP_TEST', defaultValue: false)
        choice(name: 'ENV', choices: ['dev', 'prod'])
    }
    triggers {
        cron('H 0 * * *')
    }
    tools {
        maven 'm3'
    }
    stages {
        stage('Build') {
            steps { echo "\${params.BRANCH}" }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("buildDiscarder(logRotator(numToKeepStr: '10'))");
    expect(r.generated).toContain("string(name: 'BRANCH', defaultValue: 'main', description: '目标分支')");
    expect(r.generated).toContain('cron \'H 0 * * *\'');
    expect(r.generated).toContain("maven 'm3'");
  });

  it('嵌套 stages', () => {
    const r = roundTripCode(`pipeline {
    agent none
    stages {
        stage('Parent') {
            stages {
                stage('Child A') { steps { echo 'a' } }
                stage('Child B') { steps { echo 'b' } }
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
  });
});

describe('round-trip: 并行与条件', () => {
  it('parallel + failFast', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Test') {
            failFast true
            parallel {
                stage('Unit') { steps { junit 'target/surefire-reports/*.xml' } }
                stage('Quality') { steps { echo 'quality' } }
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain('failFast true');
    // parallel 在 Declarative 中输出为 stage 内 parallel 块
    expect(r.generated).toContain("stage('Unit')");
  });

  it('when 条件: branch + allOf/anyOf/not + beforeAgent + expression', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Deploy') {
            when {
                beforeAgent true
                allOf {
                    branch 'master'
                    environment name: 'DEPLOY_ENV', value: 'production'
                    not {
                        anyOf {
                            branch 'feature/*'
                            expression { env.BUILD_TYPE == 'nightly' }
                        }
                    }
                }
            }
            steps { sh 'deploy.sh' }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("branch 'master'");
    expect(r.generated).toContain("environment name: 'DEPLOY_ENV', value: 'production'");
    expect(r.generated).toContain('beforeAgent true');
    expect(r.generated).toContain('expression {');
    expect(r.generated).toContain("env.BUILD_TYPE == 'nightly'");
  });

  it('stage 级 post', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Build') {
            post {
                always { echo 'stage done' }
                failure { echo 'stage failed' }
            }
            steps { sh 'build' }
        }
    }
}`);
    expect(r.equal).toBe(true);
  });
});

describe('round-trip: 容器步骤与值类型', () => {
  it('timeout/dir/retry 嵌套', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Build') {
            steps {
                timeout(time: 30, unit: 'MINUTES') {
                    dir('sub') {
                        retry(count: 3) {
                            sh 'mvn clean package'
                        }
                    }
                }
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("timeout(time: 30, unit: 'MINUTES') {");
  });

  it('withCredentials 凭据仅用 credentialsId', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Deploy') {
            steps {
                withCredentials([string(credentialsId: 'deploy-token', variable: 'TOKEN')]) {
                    sh 'deploy.sh'
                }
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    // 凭据只保留 ID 引用
    expect(r.generated).toContain("credentialsId: 'deploy-token'");
    expect(r.generated).not.toMatch(/secret/i);
  });

  it('值类型不串型: boolean/number/list/map/变量', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('X') {
            steps {
                echo 'flag'
                sleep time: 5, unit: 'SECONDS'
                withEnv(['A=1', 'B=2']) {
                    echo 'done'
                }
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain('sleep time: 5, unit: \'SECONDS\'');
    expect(r.generated).toContain("withEnv(['A=1', 'B=2']) {");
  });

  it('插值字符串保留双引号', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('X') {
            steps {
                echo "build \${env.BUILD_NUMBER} on \${params.ENV}"
                echo 'plain string'
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain('"build ${env.BUILD_NUMBER} on ${params.ENV}"');
  });
});

describe('未知代码保留', () => {
  it('未知 step 保留为 unknown + rawCode，不丢弃', () => {
    const r = roundTripCode(`pipeline {
    agent any
    stages {
        stage('Build') {
            steps {
                customBuild()
                sh 'mvn package'
            }
        }
    }
}`);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain('customBuild()');
    const stepNode = r.first.ir!.pipeline.stages[0].body.kind === 'steps'
      ? r.first.ir!.pipeline.stages[0].body.items[0] : null;
    expect(stepNode?.kind).toBe('step-call');
    expect((stepNode as { recognition?: string }).recognition).toBe('unknown');
    expect((stepNode as { rawCode?: string }).rawCode).toContain('customBuild()');
  });

  it('script 块原文保留（含 for 循环）', () => {
    const src = `pipeline {
    agent any
    stages {
        stage('X') {
            steps {
                script {
                    def modules = ['a', 'b', 'c']
                    for (module in modules) {
                        echo "Build \${module}"
                    }
                }
            }
        }
    }
}`;
    const r = roundTripCode(src);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain('def modules = [\'a\', \'b\', \'c\']');
    expect(r.generated).toContain('for (module in modules)');
    const lines = r.generated.split('\n');
    const scriptLine = lines.find((l) => l.trim() === 'script {') ?? '';
    const codeLine = lines.find((l) => l.includes('def modules')) ?? '';
    expect(codeLine.indexOf('def modules')).toBe(scriptLine.indexOf('script {') + 4);
  });

  it('steps 中裸 if/for Groovy → opaque-code 原样保留', () => {
    const src = `pipeline {
    agent any
    stages {
        stage('X') {
            steps {
                if (env.FOO == 'bar') {
                    echo 'yes'
                } else {
                    echo 'no'
                }
                sh 'after'
            }
        }
    }
}`;
    const r = roundTripCode(src);
    expect(r.equal).toBe(true);
    expect(r.generated).toContain("if (env.FOO == 'bar')");
    expect(r.generated).toContain('else');
    expect(r.generated).toContain("sh 'after'");
    expect(r.first.parseStatus).toBe('partial');
  });

  it('steps 内 parallel（map 形式）→ opaque 保留', () => {
    const src = `pipeline {
    agent any
    stages {
        stage('X') {
            steps {
                parallel branchA: {
                    echo 'a'
                }, branchB: {
                    echo 'b'
                }
            }
        }
    }
}`;
    const r = roundTripCode(src);
    expect(r.generated).toContain('parallel branchA:');
  });
});

describe('分类', () => {
  it('Scripted Pipeline 分类为 unsupported，不产出 IR', () => {
    const r = parseJenkinsfile(`node('linux') {
    stage('Build') {
        sh 'mvn package'
    }
}`);
    expect(r.classification).toBe('scripted');
    expect(r.parseStatus).toBe('unsupported');
    expect(r.ir).toBeNull();
  });

  it('非法 Declarative → invalid', () => {
    const r = parseJenkinsfile(`pipeline {
    agent any
    stages {
    }
}`);
    expect(r.classification).toBe('declarative');
    expect(r.parseStatus).toBe('invalid');
  });
});

describe('代码往返语义等价 (Generate∘Parse)', () => {
  it('fixture: 完整 CI 流水线', () => {
    const code = `pipeline {
    agent {
        label 'linux'
    }
    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '15'))
    }
    environment {
        APP = 'demo'
    }
    stages {
        stage('Build') {
            steps {
                checkout scm
                sh 'mvn -B clean package'
            }
        }
        stage('Test') {
            when { branch 'main' }
            parallel {
                stage('Unit') {
                    steps {
                        timeout(time: 10, unit: 'MINUTES') {
                            junit 'target/surefire-reports/*.xml'
                        }
                    }
                }
                stage('Lint') {
                    steps { echo 'lint' }
                }
            }
        }
        stage('Deploy') {
            when {
                allOf { branch 'main'; environment name: 'ENV', value: 'prod' }
            }
            steps {
                withCredentials([string(credentialsId: 'deploy-token', variable: 'TOKEN')]) {
                    sh 'deploy.sh'
                }
            }
        }
    }
    post {
        always { echo 'pipeline finished' }
        failure { echo 'pipeline failed' }
    }
}`;
    const p = parseJenkinsfile(code);
    expect(p.ir).not.toBeNull();
    const gen1 = generateJenkinsfile(p.ir!);
    const p2 = parseJenkinsfile(gen1);
    expect(normalizeIR(p.ir!)).toEqual(normalizeIR(p2.ir!));
    const gen2 = generateJenkinsfile(p2.ir!);
    // 代码往返收敛：第二次生成与第一次逐字节一致（规范化生成器）
    expect(dedent(gen2)).toBe(dedent(gen1));
  });
});
