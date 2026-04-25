
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CheckCircle, XCircle, FileText, TrendingUp, TrendingDown, Clock, FolderOpen } from 'lucide-react';
import { ResumeFile } from '@/pages/Index';

interface AnalysisResultsProps {
  resumes: ResumeFile[];
}

export const AnalysisResults = ({ resumes }: AnalysisResultsProps) => {
  const analyzedResumes = resumes.filter(r => r.analysis);
  const matchedResumes = analyzedResumes.filter(r => r.analysis?.passed);
  const rejectedResumes = analyzedResumes.filter(r => r.analysis && !r.analysis.passed);
  const [projectsPopup, setProjectsPopup] = useState<{ name: string; rawBlock: string } | null>(null);
  const [expPopup, setExpPopup] = useState<{ name: string; rawBlock: string } | null>(null);

  if (analyzedResumes.length === 0) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-gray-500">
            <FileText className="h-12 w-12 mx-auto mb-4 text-gray-300" />
            <p>No analysis results available yet.</p>
            <p className="text-sm">Upload resumes and run analysis to see detailed results.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const ScoreDisplay = ({ label, score, details }: { label: string; score: number; details: string | string[] }) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-gray-600">{score}%</span>
      </div>
      <Progress value={score} className="h-2" />
      <div className="text-xs text-gray-500">
        {Array.isArray(details) ? (
          <ul className="list-disc list-inside">
            {details.map((detail, idx) => <li key={idx}>{detail}</li>)}
          </ul>
        ) : (
          <p>{details}</p>
        )}
      </div>
    </div>
  );

  const SkillMatchDisplay = ({ analysis }: { analysis: NonNullable<ResumeFile['analysis']> }) => {
    const { skillMatch } = analysis;
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Skill Match</span>
          <span className="text-sm text-gray-600">{skillMatch.score}%</span>
        </div>
        <Progress value={skillMatch.score} className="h-2" />
        <div className="flex flex-wrap gap-1 mt-1">
          {skillMatch.matched?.map((s, i) => (
            <Badge key={i} className="bg-green-100 text-green-800 text-xs">{s} ✓</Badge>
          ))}
          {skillMatch.missing?.map((s, i) => (
            <Badge key={i} variant="outline" className="text-red-600 border-red-300 text-xs">{s} ✗</Badge>
          ))}
        </div>
      </div>
    );
  };

  const ExperienceDisplay = ({ analysis }: { analysis: NonNullable<ResumeFile['analysis']> }) => {
    const { experience } = analysis;
    const found = experience.totalMonths ?? 0;
    const required = experience.requiredMonths ?? 0;
    const meets = found >= required;
    const fmt = (m: number) => m >= 12 ? `${Math.floor(m / 12)}yr${m % 12 > 0 ? ` ${m % 12}mo` : ''}` : `${m}mo`;
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Experience</span>
          <span className="text-sm text-gray-600">{experience.score}%</span>
        </div>
        <Progress value={experience.score} className="h-2" />
        <div className="flex items-center gap-2 mt-1">
          <Clock className="h-3 w-3 text-gray-400" />
          <span className="text-xs">
            Found: <strong>{fmt(found)}</strong>
            {' '}&nbsp;|&nbsp; Required: <strong>{fmt(required)}</strong>
          </span>
          <Badge className={meets ? 'bg-green-100 text-green-800 text-xs' : 'bg-red-100 text-red-800 text-xs'}>
            {meets ? 'Meets' : 'Below'}
          </Badge>
        </div>
        <p className="text-xs text-gray-500">{experience.details}</p>
      </div>
    );
  };

  // Format raw block for readable display in popup
  const formatRawBlock = (raw: string) =>
    raw
      .replace(/\s{3,}/g, '\n\n')
      .replace(/([.!?])\s{2,}([A-Z])/g, '$1\n\n$2')
      .replace(/([.!?])\s([A-Z])/g, '$1\n$2')
      .trim();

  const ResumeCard = ({ resume }: { resume: ResumeFile }) => {
    if (!resume.analysis) return null;
    const { analysis } = resume;
    return (
      <Card className={`border-l-4 ${analysis.passed ? 'border-l-green-500' : 'border-l-red-500'}`}>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {analysis.passed ? (
                <CheckCircle className="h-5 w-5 text-green-500" />
              ) : (
                <XCircle className="h-5 w-5 text-red-500" />
              )}
              <span className="truncate">{resume.name}</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={analysis.passed ? 'default' : 'destructive'}>
                {analysis.overallScore}%
              </Badge>
              {analysis.passed ? (
                <TrendingUp className="h-4 w-4 text-green-500" />
              ) : (
                <TrendingDown className="h-4 w-4 text-red-500" />
              )}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SkillMatchDisplay analysis={analysis} />
            {/* Experience with View button */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Experience</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">{analysis.experience.score}%</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-xs"
                    onClick={() => setExpPopup({ name: resume.name, rawBlock: analysis.experience.rawBlock })}
                  >
                    <Clock className="h-3 w-3 mr-1" />
                    View Experience
                  </Button>
                </div>
              </div>
              <Progress value={analysis.experience.score} className="h-2" />
              <div className="flex items-center gap-2 mt-1">
                <Clock className="h-3 w-3 text-gray-400" />
                <span className="text-xs">
                  Found: <strong>{(() => { const m = analysis.experience.totalMonths ?? 0; return m >= 12 ? `${Math.floor(m/12)}yr${m%12>0?` ${m%12}mo`:''}` : `${m}mo`; })()}</strong>
                  {' '}&nbsp;|&nbsp; Required: <strong>{(() => { const m = analysis.experience.requiredMonths ?? 0; return m >= 12 ? `${Math.floor(m/12)}yr${m%12>0?` ${m%12}mo`:''}` : `${m}mo`; })()}</strong>
                </span>
                <Badge className={analysis.experience.totalMonths >= analysis.experience.requiredMonths ? 'bg-green-100 text-green-800 text-xs' : 'bg-red-100 text-red-800 text-xs'}>
                  {analysis.experience.totalMonths >= analysis.experience.requiredMonths ? 'Meets' : 'Below'}
                </Badge>
              </div>
              <p className="text-xs text-gray-500">{analysis.experience.details}</p>
            </div>
            <ScoreDisplay label="Education" score={analysis.education.score} details={analysis.education.details} />
            {/* Projects with View button */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Projects</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">{analysis.projects.score}%</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-xs"
                    onClick={() => setProjectsPopup({ name: resume.name, rawBlock: analysis.projects.rawBlock })}
                  >
                    <FolderOpen className="h-3 w-3 mr-1" />
                    View Projects
                  </Button>
                </div>
              </div>
              <Progress value={analysis.projects.score} className="h-2" />
              <div className="text-xs text-gray-500">
                <ul className="list-disc list-inside">
                  {analysis.projects.details.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
              </div>
            </div>
            <ScoreDisplay label="Certifications" score={analysis.certifications.score} details={analysis.certifications.details} />
            <ScoreDisplay label="Location" score={analysis.location.score} details={analysis.location.details} />
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Detailed Analysis Results</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="all" className="space-y-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="all">All Results ({analyzedResumes.length})</TabsTrigger>
              <TabsTrigger value="matched" className="text-green-700">Matched ({matchedResumes.length})</TabsTrigger>
              <TabsTrigger value="rejected" className="text-red-700">Rejected ({rejectedResumes.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="all" className="space-y-4">
              {analyzedResumes.map((resume) => <ResumeCard key={resume.id} resume={resume} />)}
            </TabsContent>

            <TabsContent value="matched" className="space-y-4">
              {matchedResumes.length > 0 ? (
                matchedResumes.map((resume) => <ResumeCard key={resume.id} resume={resume} />)
              ) : (
                <div className="text-center py-8 text-gray-500">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                  <p>No matched resumes yet.</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="rejected" className="space-y-4">
              {rejectedResumes.length > 0 ? (
                rejectedResumes.map((resume) => <ResumeCard key={resume.id} resume={resume} />)
              ) : (
                <div className="text-center py-8 text-gray-500">
                  <XCircle className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                  <p>No rejected resumes yet.</p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={!!projectsPopup} onOpenChange={() => setProjectsPopup(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-blue-500" />
              Projects — {projectsPopup?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="mt-3">
            {projectsPopup?.rawBlock ? (
              <pre className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap bg-gray-50 rounded-lg p-4 border font-sans">
                {formatRawBlock(projectsPopup.rawBlock)}
              </pre>
            ) : (
              <div className="text-center py-8 text-gray-400">
                <FolderOpen className="h-10 w-10 mx-auto mb-2" />
                <p className="text-sm">No projects section found in this resume.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!expPopup} onOpenChange={() => setExpPopup(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-blue-500" />
              Experience — {expPopup?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="mt-3">
            {expPopup?.rawBlock ? (
              <pre className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap bg-gray-50 rounded-lg p-4 border font-sans">
                {formatRawBlock(expPopup.rawBlock)}
              </pre>
            ) : (
              <div className="text-center py-8 text-gray-400">
                <Clock className="h-10 w-10 mx-auto mb-2" />
                <p className="text-sm">No experience section found in this resume.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
